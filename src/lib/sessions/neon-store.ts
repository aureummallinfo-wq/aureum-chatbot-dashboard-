import { z } from "zod";
import { AgentRuntimePinSchema } from "@/lib/agents/contracts";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import { WidgetRegistrationRateLimitError } from "@/lib/widget/lead-registration";
import {
  ConversationSchema,
  TranscriptMessageSchema,
  type BeginTurnResult,
  type CompleteTurnResult,
  type ConversationStore,
} from "@/lib/sessions/contracts";

const SequenceSchema = z
  .union([z.number().int().positive(), z.string().regex(/^\d+$/)])
  .transform((value) => Number(value));

const BeginTurnRowSchema = z.object({
  turn_state: z.enum(["claimed", "processing", "completed", "expired", "closed", "busy", "not_found"]),
  channel: z.enum(["website", "whatsapp", "messenger", "instagram"]).nullable(),
  user_sequence: SequenceSchema.nullable(),
  assistant_sequence: SequenceSchema.nullable(),
  assistant_metadata: z.unknown().nullable(),
});

const CompleteTurnRowSchema = z.object({
  turn_state: z.enum(["completed", "not_found"]),
  user_sequence: SequenceSchema.nullable(),
  assistant_sequence: SequenceSchema.nullable(),
  assistant_metadata: z.unknown().nullable(),
});

function conversationFromRow(row: unknown) {
  const parsed = z.object({
    id: z.string(),
    channel: z.string(),
    status: z.string(),
    next_sequence: SequenceSchema,
    created_at: z.coerce.date(),
    last_activity_at: z.coerce.date(),
    expires_at: z.coerce.date(),
    closed_at: z.coerce.date().nullable(),
    agent_id: z.string().nullable(),
    agent_slug: z.string(),
    agent_version_id: z.string().nullable(),
    agent_version: z.string(),
    agent_snapshot_checksum: z.string(),
    agent_environment: z.string(),
    agent_deployment_generation: SequenceSchema,
  }).parse(row);
  return ConversationSchema.parse({
    id: parsed.id,
    channel: parsed.channel,
    status: parsed.status,
    nextSequence: parsed.next_sequence,
    createdAt: parsed.created_at.toISOString(),
    lastActivityAt: parsed.last_activity_at.toISOString(),
    expiresAt: parsed.expires_at.toISOString(),
    closedAt: parsed.closed_at?.toISOString() ?? null,
    agent: {
      environment: parsed.agent_environment,
      channel: parsed.channel,
      agentId: parsed.agent_id,
      agentSlug: parsed.agent_slug,
      versionId: parsed.agent_version_id,
      version: parsed.agent_version,
      checksum: parsed.agent_snapshot_checksum,
      generation: parsed.agent_deployment_generation,
    },
  });
}

function agentPinFromRow(row: unknown) {
  const parsed = z.object({
    channel: z.string(), agent_id: z.string().nullable(), agent_slug: z.string(), agent_version_id: z.string().nullable(),
    agent_version: z.string(), agent_snapshot_checksum: z.string(), agent_environment: z.string(),
    agent_deployment_generation: SequenceSchema,
  }).parse(row);
  return AgentRuntimePinSchema.parse({
    environment: parsed.agent_environment, channel: parsed.channel, agentId: parsed.agent_id,
    agentSlug: parsed.agent_slug, versionId: parsed.agent_version_id, version: parsed.agent_version,
    checksum: parsed.agent_snapshot_checksum, generation: parsed.agent_deployment_generation,
  });
}

function messageFromRow(row: unknown) {
  const parsed = z.object({
    id: z.string(),
    conversation_id: z.string(),
    sequence: SequenceSchema,
    role: z.string(),
    content: z.string(),
    metadata: z.record(z.string(), z.unknown()),
    created_at: z.coerce.date(),
  }).parse(row);
  return TranscriptMessageSchema.parse({
    id: parsed.id,
    conversationId: parsed.conversation_id,
    sequence: parsed.sequence,
    role: parsed.role,
    content: parsed.content,
    metadata: parsed.metadata,
    createdAt: parsed.created_at.toISOString(),
  });
}

export function createPostgresConversationStore(sql: SqlExecutor): ConversationStore {
  return {
    async createConversation(input) {
      if (input.widget) {
        const rows = await sql.query(
          `WITH admission AS (
             SELECT 1 FROM chatbot_workspaces WHERE id = $18::uuid
               AND (SELECT count(*) FROM chatbot_widget_conversations
                    WHERE workspace_id = $18::uuid AND created_at > now() - interval '1 hour') < 120
               AND (SELECT count(*) FROM chatbot_widget_conversations
                    WHERE workspace_id = $18::uuid AND registration_phone_hash = $21
                      AND created_at > now() - interval '1 hour') < 3
               AND ($22::text IS NULL OR
                    (SELECT count(*) FROM chatbot_widget_conversations
                     WHERE workspace_id = $18::uuid AND registration_rate_hash = $22
                       AND created_at > now() - interval '1 hour') < 12)
           ), created_conversation AS (
             INSERT INTO chatbot_conversations
               (id, channel, session_token_hash, status, next_sequence, created_at, last_activity_at, expires_at,
                agent_id, agent_slug, agent_version_id, agent_version, agent_snapshot_checksum,
                agent_environment, agent_deployment_generation)
             SELECT $1::uuid, $2, $3, 'active', 1, $4::timestamptz, $4::timestamptz, $5::timestamptz,
                    $11::uuid, $12, $13::uuid, $14, $15, $16, $17
             FROM admission RETURNING *
           ), created_outbox AS (
             INSERT INTO chatbot_crm_outbox
               (id, event_id, aggregate_type, aggregate_id, event_type, idempotency_key, payload,
                status, attempts, next_attempt_at, created_at, updated_at)
             SELECT $6::uuid, $7::uuid, 'conversation', id, $8, $9, $10::jsonb,
                    'pending', 0, $4::timestamptz, $4::timestamptz, $4::timestamptz
             FROM created_conversation RETURNING id
           ), created_widget AS (
             INSERT INTO chatbot_widget_conversations
               (workspace_id, visitor_id, canonical_conversation_id, registration_nonce_hash,
                registration_fingerprint, registration_phone_hash, registration_rate_hash)
             SELECT $18::uuid, $19, conversation.id, $19, $20, $21, $22
             FROM created_conversation conversation CROSS JOIN created_outbox
             RETURNING id
           )
           SELECT conversation.*, widget.id AS widget_conversation_id
           FROM created_conversation conversation CROSS JOIN created_widget widget`,
          [
            input.id, input.channel, input.sessionTokenHash, input.now.toISOString(), input.expiresAt.toISOString(),
            input.registrationEvent.outboxId, input.registrationEvent.envelope.eventId,
            input.registrationEvent.envelope.eventType, input.registrationEvent.envelope.idempotencyKey,
            JSON.stringify(input.registrationEvent.envelope),
            input.agent.agentId, input.agent.agentSlug, input.agent.versionId, input.agent.version,
            input.agent.checksum, input.agent.environment, input.agent.generation,
            input.widget.workspaceId, input.widget.nonceHash, input.widget.fingerprint,
            input.widget.phoneHash, input.widget.rateKeyHash,
          ],
        );
        if (!rows[0]) throw new WidgetRegistrationRateLimitError();
        return { ...conversationFromRow(rows[0]), widgetConversationId: String((rows[0] as { widget_conversation_id: string }).widget_conversation_id) };
      }
      const rows = await sql.query(
        `WITH created_conversation AS (
           INSERT INTO chatbot_conversations
             (id, channel, session_token_hash, status, next_sequence, created_at, last_activity_at, expires_at,
              agent_id, agent_slug, agent_version_id, agent_version, agent_snapshot_checksum,
              agent_environment, agent_deployment_generation)
           VALUES ($1::uuid, $2, $3, 'active', 1, $4::timestamptz, $4::timestamptz, $5::timestamptz,
                   $11::uuid, $12, $13::uuid, $14, $15, $16, $17)
           RETURNING *
         ), created_outbox AS (
           INSERT INTO chatbot_crm_outbox
             (id, event_id, aggregate_type, aggregate_id, event_type, idempotency_key, payload,
              status, attempts, next_attempt_at, created_at, updated_at)
           SELECT $6::uuid, $7::uuid, 'conversation', id, $8, $9, $10::jsonb,
                  'pending', 0, $4::timestamptz, $4::timestamptz, $4::timestamptz
           FROM created_conversation
           RETURNING id
         )
         SELECT conversation.*
         FROM created_conversation AS conversation
         CROSS JOIN created_outbox`,
        [
          input.id,
          input.channel,
          input.sessionTokenHash,
          input.now.toISOString(),
          input.expiresAt.toISOString(),
          input.registrationEvent.outboxId,
          input.registrationEvent.envelope.eventId,
          input.registrationEvent.envelope.eventType,
          input.registrationEvent.envelope.idempotencyKey,
          JSON.stringify(input.registrationEvent.envelope),
          input.agent.agentId,
          input.agent.agentSlug,
          input.agent.versionId,
          input.agent.version,
          input.agent.checksum,
          input.agent.environment,
          input.agent.generation,
        ],
      );
      return conversationFromRow(rows[0]);
    },

    async beginTurn(input): Promise<BeginTurnResult> {
      const rows = await sql.query(
        `SELECT * FROM chatbot_begin_turn(
          $1::uuid, $2, $3::uuid, $4::uuid, $5, $6::timestamptz, $7::timestamptz
        )`,
        [
          input.conversationId,
          input.sessionTokenHash,
          input.turnId,
          input.userMessageId,
          input.content,
          input.now.toISOString(),
          input.staleBefore.toISOString(),
        ],
      );
      const row = BeginTurnRowSchema.parse(rows[0]);
      const protectedStates = new Set(["claimed", "processing", "completed"]);
      if (protectedStates.has(row.turn_state)) {
        const messageRows = await sql.query(
          `SELECT message.content
           FROM chatbot_turns turn_state
           JOIN chatbot_messages message ON message.id = turn_state.user_message_id
           WHERE turn_state.turn_id = $1::uuid AND turn_state.conversation_id = $2::uuid
           LIMIT 1`,
          [input.turnId, input.conversationId],
        ) as Array<{ content: string }>;
        if (messageRows[0]?.content !== input.content) {
          return { state: "conflict", channel: row.channel };
        }
      }
      const agentRows = row.turn_state === "not_found" ? [] : await sql.query(
        `SELECT channel, agent_id, agent_slug, agent_version_id, agent_version,
                agent_snapshot_checksum, agent_environment, agent_deployment_generation
         FROM chatbot_conversations WHERE id = $1::uuid`,
        [input.conversationId],
      );
      const agent = agentRows[0] ? agentPinFromRow(agentRows[0]) : null;
      if (row.turn_state === "claimed" || row.turn_state === "processing") {
        return {
          state: row.turn_state,
          channel: z.enum(["website", "whatsapp", "messenger", "instagram"]).parse(row.channel),
          userSequence: z.number().parse(row.user_sequence),
          agent: AgentRuntimePinSchema.parse(agent),
        };
      }
      if (row.turn_state === "completed") {
        return {
          state: "completed",
          channel: z.enum(["website", "whatsapp", "messenger", "instagram"]).parse(row.channel),
          userSequence: z.number().parse(row.user_sequence),
          assistantSequence: z.number().parse(row.assistant_sequence),
          assistantMetadata: row.assistant_metadata,
          agent: AgentRuntimePinSchema.parse(agent),
        };
      }
      return { state: row.turn_state, channel: row.channel };
    },

    async completeTurn(input): Promise<CompleteTurnResult> {
      const rows = await sql.query(
        `SELECT * FROM chatbot_complete_turn(
          $1::uuid, $2, $3::uuid, $4::uuid, $5, $6::jsonb, $7::timestamptz
        )`,
        [
          input.conversationId,
          input.sessionTokenHash,
          input.turnId,
          input.assistantMessageId,
          input.content,
          JSON.stringify(input.metadata),
          input.now.toISOString(),
        ],
      );
      const row = CompleteTurnRowSchema.parse(rows[0]);
      if (row.turn_state === "not_found") return { state: "not_found" };
      return {
        state: "completed",
        userSequence: z.number().parse(row.user_sequence),
        assistantSequence: z.number().parse(row.assistant_sequence),
        assistantMetadata: row.assistant_metadata,
      };
    },

    async listMessages(input) {
      const authRows = await sql.query(
        `SELECT 1 AS authorized
         FROM chatbot_conversations
         WHERE id = $1::uuid AND session_token_hash = $2
           AND status = 'active' AND expires_at > clock_timestamp()`,
        [input.conversationId, input.sessionTokenHash],
      );
      if (!authRows.length) return null;

      const rows = await sql.query(
        `SELECT id, conversation_id, sequence, role, content, metadata, created_at
         FROM chatbot_messages
         WHERE conversation_id = $1::uuid AND sequence > $2
         ORDER BY sequence ASC
         LIMIT $3`,
        [input.conversationId, input.afterSequence, input.limit],
      );
      return rows.map(messageFromRow);
    },

    async closeConversation(input) {
      const rows = await sql.query(
        `UPDATE chatbot_conversations
         SET status = 'closed', closed_at = $3::timestamptz, last_activity_at = $3::timestamptz
         WHERE id = $1::uuid AND session_token_hash = $2 AND status <> 'closed'
         RETURNING id`,
        [input.conversationId, input.sessionTokenHash, input.now.toISOString()],
      );
      if (rows.length) return true;
      const existing = await sql.query(
        `SELECT 1 AS authorized FROM chatbot_conversations
         WHERE id = $1::uuid AND session_token_hash = $2 AND status = 'closed'`,
        [input.conversationId, input.sessionTokenHash],
      );
      return existing.length > 0;
    },
    async agentForConversation(input) {
      const rows = await sql.query(
        `SELECT channel, agent_id, agent_slug, agent_version_id, agent_version,
                agent_snapshot_checksum, agent_environment, agent_deployment_generation
         FROM chatbot_conversations WHERE id = $1::uuid AND session_token_hash = $2
           AND status = 'active' AND expires_at > clock_timestamp()`,
        [input.conversationId, input.sessionTokenHash],
      );
      return rows[0] ? agentPinFromRow(rows[0]) : null;
    },
  };
}

let store: ConversationStore | null = null;

export function getConversationStore(environment: NodeJS.ProcessEnv = process.env) {
  if (store) return store;
  store = createPostgresConversationStore(getSqlExecutor(environment));
  return store;
}


