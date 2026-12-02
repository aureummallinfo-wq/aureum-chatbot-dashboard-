import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import {
  ConversationControlItemSchema,
  ConversationControlSummarySchema,
  type ConversationControlFilter,
  type ConversationControlStore,
} from "@/lib/conversations/contracts";

const CountSchema = z.union([z.number().nonnegative(), z.string().regex(/^\d+$/)]).transform(Number);

function conversationFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), channel: z.string(), status: z.string(), message_count: CountSchema,
    created_at: z.coerce.date(), last_activity_at: z.coerce.date(), last_message_at: z.coerce.date().nullable(),
    expires_at: z.coerce.date(), closed_at: z.coerce.date().nullable(),
    agent_id: z.string().nullable(), agent_slug: z.string(), agent_version_id: z.string().nullable(),
    agent_version: z.string(), agent_snapshot_checksum: z.string(), agent_environment: z.string(),
    agent_deployment_generation: CountSchema, crm_status: z.string().nullable(), crm_attempts: CountSchema.nullable(),
    crm_last_error_code: z.string().nullable(),
  }).parse(row);

  return ConversationControlItemSchema.parse({
    id: value.id,
    channel: value.channel,
    status: value.status,
    messageCount: value.message_count,
    createdAt: value.created_at.toISOString(),
    lastActivityAt: value.last_activity_at.toISOString(),
    lastMessageAt: value.last_message_at?.toISOString() ?? null,
    expiresAt: value.expires_at.toISOString(),
    closedAt: value.closed_at?.toISOString() ?? null,
    agent: {
      environment: value.agent_environment,
      channel: value.channel,
      agentId: value.agent_id,
      agentSlug: value.agent_slug,
      versionId: value.agent_version_id,
      version: value.agent_version,
      checksum: value.agent_snapshot_checksum,
      generation: value.agent_deployment_generation,
    },
    crmSync: {
      status: value.crm_status,
      attempts: value.crm_attempts ?? 0,
      lastErrorCode: value.crm_last_error_code,
    },
  });
}

export function createPostgresConversationControlStore(sql: SqlExecutor): ConversationControlStore {
  return {
    async summary() {
      const rows = await sql.query(
        `SELECT
           COUNT(*) AS total,
           COUNT(*) FILTER (WHERE status = 'active') AS active,
           COUNT(*) FILTER (WHERE status = 'expired') AS expired,
           COUNT(*) FILTER (WHERE status = 'closed') AS closed,
           COUNT(*) FILTER (WHERE channel = 'website') AS website,
           COUNT(*) FILTER (WHERE channel = 'whatsapp') AS whatsapp,
           COUNT(*) FILTER (WHERE channel = 'messenger') AS messenger,
           COUNT(*) FILTER (WHERE channel = 'instagram') AS instagram,
           (SELECT COUNT(*) FROM chatbot_messages) AS messages,
           (SELECT COUNT(*) FROM chatbot_crm_outbox WHERE status = 'pending') AS crm_pending,
           (SELECT COUNT(*) FROM chatbot_crm_outbox WHERE status = 'processing') AS crm_processing,
           (SELECT COUNT(*) FROM chatbot_crm_outbox WHERE status = 'succeeded') AS crm_succeeded,
           (SELECT COUNT(*) FROM chatbot_crm_outbox WHERE status = 'dead') AS crm_dead
         FROM chatbot_conversations`,
      );
      const value = z.object({
        total: CountSchema, active: CountSchema, expired: CountSchema, closed: CountSchema,
        website: CountSchema, whatsapp: CountSchema, messenger: CountSchema, instagram: CountSchema,
        messages: CountSchema, crm_pending: CountSchema, crm_processing: CountSchema,
        crm_succeeded: CountSchema, crm_dead: CountSchema,
      }).parse(rows[0]);
      return ConversationControlSummarySchema.parse({
        total: value.total,
        messages: value.messages,
        byStatus: { active: value.active, expired: value.expired, closed: value.closed },
        byChannel: {
          website: value.website,
          whatsapp: value.whatsapp,
          messenger: value.messenger,
          instagram: value.instagram,
        },
        crm: {
          pending: value.crm_pending,
          processing: value.crm_processing,
          succeeded: value.crm_succeeded,
          dead: value.crm_dead,
        },
      });
    },

    async list(filter: ConversationControlFilter) {
      const rows = await sql.query(
        `SELECT conversation.id, conversation.channel, conversation.status,
                conversation.created_at, conversation.last_activity_at, conversation.expires_at, conversation.closed_at,
                conversation.agent_id, conversation.agent_slug, conversation.agent_version_id,
                conversation.agent_version, conversation.agent_snapshot_checksum,
                conversation.agent_environment, conversation.agent_deployment_generation,
                (SELECT COUNT(*) FROM chatbot_messages AS message WHERE message.conversation_id = conversation.id) AS message_count,
                (SELECT MAX(message.created_at) FROM chatbot_messages AS message WHERE message.conversation_id = conversation.id) AS last_message_at,
                latest_outbox.status AS crm_status, latest_outbox.attempts AS crm_attempts,
                latest_outbox.last_error_code AS crm_last_error_code
         FROM chatbot_conversations AS conversation
         LEFT JOIN LATERAL (
           SELECT status, attempts, last_error_code
           FROM chatbot_crm_outbox
           WHERE aggregate_id = conversation.id
           ORDER BY created_at DESC
           LIMIT 1
         ) AS latest_outbox ON TRUE
         WHERE ($1::text IS NULL OR conversation.channel = $1)
           AND ($2::text IS NULL OR conversation.status = $2)
         ORDER BY conversation.last_activity_at DESC, conversation.id
         LIMIT $3`,
        [filter.channel ?? null, filter.status ?? null, filter.limit],
      );
      return rows.map(conversationFromRow);
    },
  };
}

let store: ConversationControlStore | null = null;

export function getConversationControlStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresConversationControlStore(getSqlExecutor(environment));
  return store;
}
