import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import { CHANNELS, ChannelSchema } from "@/lib/platform/contract";
import {
  AnalyticsAggregateSchema,
  type AnalyticsStore,
} from "@/lib/analytics/contracts";

const CountSchema = z.union([
  z.number().nonnegative(),
  z.string().regex(/^\d+(?:\.\d+)?$/),
]).transform(Number);

export function createPostgresAnalyticsStore(sql: SqlExecutor): AnalyticsStore {
  return {
    async aggregate(input) {
      const parameters = [input.from.toISOString(), input.to.toISOString()];
      const [journeyRows, usageRows, capacityRows, channelRows, agentRows] = await Promise.all([
        sql.query(
          `SELECT
             (SELECT COUNT(*) FROM chatbot_conversations
              WHERE created_at >= $1::timestamptz AND created_at <= $2::timestamptz) AS started,
             COUNT(DISTINCT aggregate_id) FILTER (WHERE event_type = 'lead.registered') AS registered,
             COUNT(DISTINCT aggregate_id) FILTER (WHERE event_type = 'sales.follow_up_requested') AS callback_requested,
             COUNT(DISTINCT aggregate_id) FILTER (WHERE event_type = 'site_visit.requested') AS site_visit_requested,
             COUNT(DISTINCT aggregate_id) FILTER (WHERE event_type = 'lead.registered' AND status = 'succeeded') AS crm_synchronized
           FROM chatbot_crm_outbox
           WHERE created_at >= $1::timestamptz AND created_at <= $2::timestamptz`,
          parameters,
        ),
        sql.query(
          `SELECT
             COUNT(*) AS assistant_replies,
             COUNT(*) FILTER (WHERE metadata->'provider'->>'mode' = 'model') AS model,
             COUNT(*) FILTER (WHERE metadata->'provider'->>'mode' = 'deterministic') AS deterministic,
             COUNT(*) FILTER (WHERE metadata->'provider'->>'mode' = 'deterministic_fallback') AS deterministic_fallback
           FROM chatbot_messages
           WHERE role = 'assistant' AND created_at >= $1::timestamptz AND created_at <= $2::timestamptz`,
          parameters,
        ),
        sql.query(
          `SELECT
             (SELECT COUNT(*) FROM chatbot_operational_events
              WHERE occurred_at >= $1::timestamptz AND occurred_at <= $2::timestamptz) AS operation_requests,
             COALESCE((SELECT MAX(hourly_starts) FROM (
               SELECT COUNT(*) AS hourly_starts
               FROM chatbot_conversations
               WHERE created_at >= $1::timestamptz AND created_at <= $2::timestamptz
               GROUP BY date_trunc('hour', created_at)
             ) AS hourly), 0) AS peak_hourly_conversation_starts,
             (SELECT PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms)
              FROM chatbot_operational_events
              WHERE operation = 'conversation.turn'
                AND occurred_at >= $1::timestamptz AND occurred_at <= $2::timestamptz) AS conversation_turn_p95_ms,
             (SELECT COUNT(*) FROM chatbot_conversations
              WHERE status = 'active' AND expires_at > $2::timestamptz) AS active_sessions`,
          parameters,
        ),
        sql.query(
          `SELECT conversation.channel,
                  COUNT(DISTINCT conversation.id) AS conversations,
                  COUNT(message.id) AS messages
           FROM chatbot_conversations AS conversation
           LEFT JOIN chatbot_messages AS message
             ON message.conversation_id = conversation.id
            AND message.created_at >= $1::timestamptz
            AND message.created_at <= $2::timestamptz
           WHERE conversation.created_at >= $1::timestamptz AND conversation.created_at <= $2::timestamptz
           GROUP BY conversation.channel
           ORDER BY conversation.channel`,
          parameters,
        ),
        sql.query(
          `SELECT COALESCE(conversation.agent_version, 'unknown') AS agent_version,
                  conversation.channel,
                  COUNT(DISTINCT conversation.id) AS conversations,
                  COUNT(message.id) AS messages
           FROM chatbot_conversations AS conversation
           LEFT JOIN chatbot_messages AS message
             ON message.conversation_id = conversation.id
            AND message.created_at >= $1::timestamptz
            AND message.created_at <= $2::timestamptz
           WHERE conversation.created_at >= $1::timestamptz AND conversation.created_at <= $2::timestamptz
           GROUP BY COALESCE(conversation.agent_version, 'unknown'), conversation.channel
           ORDER BY conversations DESC, agent_version, conversation.channel
           LIMIT 50`,
          parameters,
        ),
      ]);

      const journey = z.object({
        started: CountSchema,
        registered: CountSchema,
        callback_requested: CountSchema,
        site_visit_requested: CountSchema,
        crm_synchronized: CountSchema,
      }).parse(journeyRows[0]);
      const usage = z.object({
        assistant_replies: CountSchema,
        model: CountSchema,
        deterministic: CountSchema,
        deterministic_fallback: CountSchema,
      }).parse(usageRows[0]);
      const capacity = z.object({
        operation_requests: CountSchema,
        peak_hourly_conversation_starts: CountSchema,
        conversation_turn_p95_ms: CountSchema.nullable(),
        active_sessions: CountSchema,
      }).parse(capacityRows[0]);
      const parsedChannels = channelRows.map((row) => z.object({
        channel: ChannelSchema,
        conversations: CountSchema,
        messages: CountSchema,
      }).parse(row));
      const channels = CHANNELS.map((channel) => {
        const row = parsedChannels.find((candidate) => candidate.channel === channel);
        return { channel, conversations: Math.trunc(row?.conversations ?? 0), messages: Math.trunc(row?.messages ?? 0) };
      });
      const agentVersions = agentRows.map((row) => {
        const value = z.object({
          agent_version: z.string(),
          channel: ChannelSchema,
          conversations: CountSchema,
          messages: CountSchema,
        }).parse(row);
        return {
          agentVersion: value.agent_version,
          channel: value.channel,
          conversations: Math.trunc(value.conversations),
          messages: Math.trunc(value.messages),
        };
      });

      return AnalyticsAggregateSchema.parse({
        journey: {
          started: Math.trunc(journey.started),
          registered: Math.trunc(journey.registered),
          qualified: null,
          callbackRequested: Math.trunc(journey.callback_requested),
          siteVisitRequested: Math.trunc(journey.site_visit_requested),
          crmSynchronized: Math.trunc(journey.crm_synchronized),
        },
        usage: {
          assistantReplies: Math.trunc(usage.assistant_replies),
          model: Math.trunc(usage.model),
          deterministic: Math.trunc(usage.deterministic),
          deterministicFallback: Math.trunc(usage.deterministic_fallback),
        },
        capacity: {
          operationRequests: Math.trunc(capacity.operation_requests),
          peakHourlyConversationStarts: Math.trunc(capacity.peak_hourly_conversation_starts),
          conversationTurnP95Ms: capacity.conversation_turn_p95_ms === null ? null : Math.round(capacity.conversation_turn_p95_ms),
          activeSessions: Math.trunc(capacity.active_sessions),
        },
        channels,
        agentVersions,
      });
    },
  };
}

let store: AnalyticsStore | null = null;

export function getAnalyticsStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresAnalyticsStore(getSqlExecutor(environment));
  return store;
}
