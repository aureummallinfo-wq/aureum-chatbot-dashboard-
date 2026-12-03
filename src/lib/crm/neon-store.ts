import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import {
  CrmOutboxEventSchema,
  CrmReconciliationSummarySchema,
  type CrmOutboxStore,
} from "@/lib/crm/contracts";

const IntegerSchema = z
  .union([z.number().int().nonnegative(), z.string().regex(/^\d+$/)])
  .transform((value) => Number(value));

function eventFromRow(row: unknown) {
  const parsed = z.object({
    id: z.string(),
    event_id: z.string(),
    event_type: z.string(),
    idempotency_key: z.string(),
    payload: z.unknown(),
    attempts: IntegerSchema,
    created_at: z.coerce.date(),
  }).parse(row);
  return CrmOutboxEventSchema.parse({
    id: parsed.id,
    eventId: parsed.event_id,
    eventType: parsed.event_type,
    idempotencyKey: parsed.idempotency_key,
    payload: parsed.payload,
    attemptNumber: parsed.attempts,
    createdAt: parsed.created_at.toISOString(),
  });
}

export function createPostgresCrmOutboxStore(sql: SqlExecutor): CrmOutboxStore {
  return {
    async claimBatch(input) {
      const rows = await sql.query(
        `SELECT * FROM chatbot_claim_crm_outbox($1, $2, $3::timestamptz, $4::timestamptz)`,
        [input.workerId, input.limit, input.now.toISOString(), input.staleBefore.toISOString()],
      );
      return rows.map(eventFromRow);
    },

    async recordSuccess(input) {
      const rows = await sql.query(
        `WITH updated AS (
           UPDATE chatbot_crm_outbox
           SET status = 'succeeded', delivered_at = $6::timestamptz, updated_at = $6::timestamptz,
               locked_at = NULL, locked_by = NULL, last_error_code = NULL, last_http_status = $4
           WHERE id = $1::uuid AND event_id = $2::uuid AND status = 'processing' AND locked_by = $3
           RETURNING id, attempts
         )
         INSERT INTO chatbot_crm_delivery_attempts
           (id, outbox_id, attempt_number, outcome, http_status, error_code, duration_ms, started_at, completed_at)
         SELECT $5::uuid, id, attempts, 'succeeded', $4, NULL, $7,
                $6::timestamptz - ($7 * INTERVAL '1 millisecond'), $6::timestamptz
         FROM updated
         RETURNING attempt_number`,
        [
          input.event.id,
          input.event.eventId,
          input.workerId,
          input.httpStatus,
          input.attemptId,
          input.completedAt.toISOString(),
          input.durationMs,
        ],
      );
      return rows.length === 1;
    },

    async recordFailure(input) {
      const status = input.outcome === "dead" ? "dead" : "pending";
      const rows = await sql.query(
        `WITH updated AS (
           UPDATE chatbot_crm_outbox
           SET status = $4, next_attempt_at = $5::timestamptz, updated_at = $6::timestamptz,
               locked_at = NULL, locked_by = NULL, last_error_code = $7, last_http_status = $8
           WHERE id = $1::uuid AND event_id = $2::uuid AND status = 'processing' AND locked_by = $3
           RETURNING id, attempts
         )
         INSERT INTO chatbot_crm_delivery_attempts
           (id, outbox_id, attempt_number, outcome, http_status, error_code, duration_ms, started_at, completed_at)
         SELECT $9::uuid, id, attempts, $10, $8, $7, $11,
                $6::timestamptz - ($11 * INTERVAL '1 millisecond'), $6::timestamptz
         FROM updated
         RETURNING attempt_number`,
        [
          input.event.id,
          input.event.eventId,
          input.workerId,
          status,
          input.nextAttemptAt.toISOString(),
          input.completedAt.toISOString(),
          input.errorCode,
          input.httpStatus,
          input.attemptId,
          input.outcome,
          input.durationMs,
        ],
      );
      return rows.length === 1;
    },

    async redactDelivered(input) {
      const rows = await sql.query(
        `SELECT chatbot_redact_succeeded_crm_outbox(
           $1::timestamptz, $2::timestamptz, $3
         ) AS redacted`,
        [input.before.toISOString(), input.now.toISOString(), input.limit],
      ) as Array<{ redacted: number | string }>;
      return Number(rows[0]?.redacted ?? 0);
    },

    async reconciliation(input) {
      const rows = await sql.query(
        `SELECT
           COUNT(*) AS total,
           COUNT(*) FILTER (WHERE status = 'pending') AS pending,
           COUNT(*) FILTER (WHERE status = 'processing') AS processing,
           COUNT(*) FILTER (WHERE status = 'succeeded') AS succeeded,
           COUNT(*) FILTER (WHERE status = 'dead') AS dead,
           COUNT(*) FILTER (WHERE status = 'processing' AND locked_at <= $1::timestamptz) AS stale_processing,
           MIN(created_at) FILTER (WHERE status = 'pending') AS oldest_pending_at,
           COALESCE(
             ARRAY_AGG(event_id ORDER BY updated_at DESC) FILTER (WHERE status = 'dead'),
             ARRAY[]::uuid[]
           )[1:100] AS dead_event_ids
         FROM chatbot_crm_outbox`,
        [input.staleBefore.toISOString()],
      );
      const row = z.object({
        total: IntegerSchema,
        pending: IntegerSchema,
        processing: IntegerSchema,
        succeeded: IntegerSchema,
        dead: IntegerSchema,
        stale_processing: IntegerSchema,
        oldest_pending_at: z.coerce.date().nullable(),
        dead_event_ids: z.array(z.string()),
      }).parse(rows[0]);
      return CrmReconciliationSummarySchema.parse({
        generatedAt: input.now.toISOString(),
        total: row.total,
        pending: row.pending,
        processing: row.processing,
        succeeded: row.succeeded,
        dead: row.dead,
        staleProcessing: row.stale_processing,
        oldestPendingAt: row.oldest_pending_at?.toISOString() ?? null,
        deadEventIds: row.dead_event_ids,
      });
    },
  };
}

let store: CrmOutboxStore | null = null;

export function getCrmOutboxStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresCrmOutboxStore(getSqlExecutor(environment));
  return store;
}
