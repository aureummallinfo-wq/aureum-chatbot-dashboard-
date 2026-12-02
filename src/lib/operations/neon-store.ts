import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import {
  OPERATIONS_VERSION,
  OperationalIncidentSchema,
  OperationalSnapshotSchema,
  type IncidentUpdate,
  type OperationalEvent,
  type OperationalIncident,
  type OperationsStore,
} from "@/lib/operations/contracts";

const CountSchema = z
  .union([z.number().nonnegative(), z.string().regex(/^\d+(?:\.\d+)?$/)])
  .transform((value) => Number(value));

function incidentFromRow(row: unknown): OperationalIncident {
  const parsed = z.object({
    id: z.string(),
    fingerprint: z.string(),
    source: z.string(),
    severity: z.string(),
    status: z.string(),
    summary: z.string(),
    details: z.array(z.string()),
    occurrences: CountSchema,
    owner: z.string().nullable(),
    resolution: z.string().nullable(),
    first_detected_at: z.coerce.date(),
    last_detected_at: z.coerce.date(),
    acknowledged_at: z.coerce.date().nullable(),
    resolved_at: z.coerce.date().nullable(),
  }).parse(row);
  return OperationalIncidentSchema.parse({
    id: parsed.id,
    fingerprint: parsed.fingerprint,
    source: parsed.source,
    severity: parsed.severity,
    status: parsed.status,
    summary: parsed.summary,
    details: parsed.details,
    occurrences: parsed.occurrences,
    owner: parsed.owner,
    resolution: parsed.resolution,
    firstDetectedAt: parsed.first_detected_at.toISOString(),
    lastDetectedAt: parsed.last_detected_at.toISOString(),
    acknowledgedAt: parsed.acknowledged_at?.toISOString() ?? null,
    resolvedAt: parsed.resolved_at?.toISOString() ?? null,
  });
}

export function createPostgresOperationsStore(sql: SqlExecutor): OperationsStore {
  return {
    async recordEvent(rawEvent: OperationalEvent) {
      const event = rawEvent;
      await sql.query(
        `INSERT INTO chatbot_operational_events
          (id, operation, method, status_code, duration_ms, outcome, occurred_at,
           agent_context, agent_version_id, agent_version)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::timestamptz, $8, $9::uuid, $10)`,
        [
          randomUUID(),
          event.operation,
          event.method,
          event.statusCode,
          event.durationMs,
          event.outcome,
          event.occurredAt.toISOString(),
          event.agentContext,
          event.agentVersionId,
          event.agentVersion,
        ],
      );
    },

    async snapshot(input) {
      const from = new Date(input.now.getTime() - input.windowMinutes * 60_000);
      const [metricRows, answerRows, sessionRows, crmRows, incidentRows] = await Promise.all([
        sql.query(
          `SELECT operation,
                  COUNT(*) AS requests,
                  COUNT(*) FILTER (WHERE outcome = 'client_error') AS client_errors,
                  COUNT(*) FILTER (WHERE outcome = 'server_error') AS server_errors,
                  PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_duration_ms
           FROM chatbot_operational_events
           WHERE occurred_at >= $1::timestamptz AND occurred_at <= $2::timestamptz
           GROUP BY operation
           ORDER BY operation`,
          [from.toISOString(), input.now.toISOString()],
        ),
        sql.query(
          `SELECT COUNT(*) AS completed,
                  COUNT(*) FILTER (WHERE metadata->'provider'->>'mode' = 'model') AS model,
                  COUNT(*) FILTER (WHERE metadata->'provider'->>'mode' = 'deterministic') AS deterministic,
                  COUNT(*) FILTER (WHERE metadata->'provider'->>'mode' = 'deterministic_fallback') AS deterministic_fallback
           FROM chatbot_messages
           WHERE role = 'assistant' AND created_at >= $1::timestamptz AND created_at <= $2::timestamptz`,
          [from.toISOString(), input.now.toISOString()],
        ),
        sql.query(
          `SELECT
             (SELECT COUNT(*) FROM chatbot_conversations
              WHERE status = 'active' AND expires_at > $1::timestamptz) AS active,
             (SELECT COUNT(*) FROM chatbot_turns
              WHERE state = 'processing' AND claimed_at <= $2::timestamptz) AS stuck_turns`,
          [input.now.toISOString(), input.staleTurnBefore.toISOString()],
        ),
        sql.query(
          `SELECT COUNT(*) FILTER (WHERE status = 'pending') AS pending,
                  COUNT(*) FILTER (WHERE status = 'processing') AS processing,
                  COUNT(*) FILTER (WHERE status = 'succeeded') AS succeeded,
                  COUNT(*) FILTER (WHERE status = 'dead') AS dead,
                  COUNT(*) FILTER (WHERE status = 'processing' AND locked_at <= $1::timestamptz) AS stale_processing,
                  MIN(created_at) FILTER (WHERE status = 'pending') AS oldest_pending_at
           FROM chatbot_crm_outbox`,
          [input.staleTurnBefore.toISOString()],
        ),
        sql.query(
          `SELECT COUNT(*) FILTER (WHERE status = 'open') AS open,
                  COUNT(*) FILTER (WHERE status = 'acknowledged') AS acknowledged
           FROM chatbot_incidents`,
        ),
      ]);

      const metrics = metricRows.map((row) => {
        const parsed = z.object({
          operation: z.string(),
          requests: CountSchema,
          client_errors: CountSchema,
          server_errors: CountSchema,
          p95_duration_ms: CountSchema.nullable(),
        }).parse(row);
        return {
          operation: parsed.operation,
          requests: Math.trunc(parsed.requests),
          clientErrors: Math.trunc(parsed.client_errors),
          serverErrors: Math.trunc(parsed.server_errors),
          p95DurationMs: parsed.p95_duration_ms === null ? null : Math.round(parsed.p95_duration_ms),
        };
      });
      const totals = metrics.reduce(
        (result, metric) => ({
          total: result.total + metric.requests,
          clientErrors: result.clientErrors + metric.clientErrors,
          serverErrors: result.serverErrors + metric.serverErrors,
        }),
        { total: 0, clientErrors: 0, serverErrors: 0 },
      );
      const answers = z.object({
        completed: CountSchema,
        model: CountSchema,
        deterministic: CountSchema,
        deterministic_fallback: CountSchema,
      }).parse(answerRows[0]);
      const sessions = z.object({ active: CountSchema, stuck_turns: CountSchema }).parse(sessionRows[0]);
      const crm = z.object({
        pending: CountSchema,
        processing: CountSchema,
        succeeded: CountSchema,
        dead: CountSchema,
        stale_processing: CountSchema,
        oldest_pending_at: z.coerce.date().nullable(),
      }).parse(crmRows[0]);
      const incidents = z.object({ open: CountSchema, acknowledged: CountSchema }).parse(incidentRows[0]);
      const oldestPendingAgeMinutes = crm.oldest_pending_at === null
        ? null
        : Math.max(0, (input.now.getTime() - crm.oldest_pending_at.getTime()) / 60_000);

      return OperationalSnapshotSchema.parse({
        operationsVersion: OPERATIONS_VERSION,
        generatedAt: input.now.toISOString(),
        window: { minutes: input.windowMinutes, from: from.toISOString(), to: input.now.toISOString() },
        requests: {
          ...totals,
          serverErrorRate: totals.total === 0 ? 0 : totals.serverErrors / totals.total,
          byOperation: metrics,
        },
        answers: {
          completed: answers.completed,
          model: answers.model,
          deterministic: answers.deterministic,
          deterministicFallback: answers.deterministic_fallback,
          fallbackRate: answers.completed === 0 ? 0 : answers.deterministic_fallback / answers.completed,
        },
        sessions: { active: sessions.active, stuckTurns: sessions.stuck_turns },
        crm: {
          pending: crm.pending,
          processing: crm.processing,
          succeeded: crm.succeeded,
          dead: crm.dead,
          staleProcessing: crm.stale_processing,
          oldestPendingAgeMinutes,
        },
        incidents: { open: incidents.open, acknowledged: incidents.acknowledged },
      });
    },

    async upsertMonitorIncident(input) {
      const incidentId = randomUUID();
      const fingerprint = `monitor:${input.alert.code}`;
      const rows = await sql.query(
        `WITH incident AS (
           INSERT INTO chatbot_incidents
             (id, fingerprint, source, severity, status, summary, details, occurrences,
              first_detected_at, last_detected_at)
           VALUES ($1::uuid, $2, 'monitor', $3, 'open', $4, $5::jsonb, 1,
                   $6::timestamptz, $6::timestamptz)
           ON CONFLICT (fingerprint) DO UPDATE
           SET severity = EXCLUDED.severity,
               summary = EXCLUDED.summary,
               details = EXCLUDED.details,
               occurrences = chatbot_incidents.occurrences + 1,
               last_detected_at = EXCLUDED.last_detected_at,
               status = CASE WHEN chatbot_incidents.status = 'resolved' THEN 'open' ELSE chatbot_incidents.status END,
               acknowledged_at = CASE WHEN chatbot_incidents.status = 'resolved' THEN NULL ELSE chatbot_incidents.acknowledged_at END,
               resolved_at = NULL,
               resolution = CASE WHEN chatbot_incidents.status = 'resolved' THEN NULL ELSE chatbot_incidents.resolution END
           RETURNING *
         ), logged AS (
           INSERT INTO chatbot_incident_events (id, incident_id, action, actor, note, created_at)
           SELECT $7::uuid, id, 'detected', 'system-monitor', $4, $6::timestamptz FROM incident
         )
         SELECT * FROM incident`,
        [
          incidentId,
          fingerprint,
          input.alert.severity,
          input.alert.summary,
          JSON.stringify(input.alert.details),
          input.detectedAt.toISOString(),
          randomUUID(),
        ],
      );
      return incidentFromRow(rows[0]);
    },

    async listIncidents(input) {
      const rows = await sql.query(
        `SELECT * FROM chatbot_incidents
         WHERE ($1 = 'all')
            OR ($1 = 'active' AND status IN ('open', 'acknowledged'))
            OR status = $1
         ORDER BY
           CASE severity WHEN 'p1' THEN 1 WHEN 'p2' THEN 2 WHEN 'p3' THEN 3 ELSE 4 END,
           last_detected_at DESC
         LIMIT $2`,
        [input.status, input.limit],
      );
      return rows.map(incidentFromRow);
    },

    async updateIncident(input) {
      const update: IncidentUpdate = input.update;
      const isResolve = update.action === "resolve";
      const rows = await sql.query(
        `WITH updated AS (
           UPDATE chatbot_incidents
           SET status = $2,
               owner = $3,
               acknowledged_at = CASE
                 WHEN $2 = 'acknowledged' THEN COALESCE(acknowledged_at, $5::timestamptz)
                 ELSE COALESCE(acknowledged_at, $5::timestamptz)
               END,
               resolved_at = CASE WHEN $2 = 'resolved' THEN $5::timestamptz ELSE resolved_at END,
               resolution = CASE WHEN $2 = 'resolved' THEN $4 ELSE resolution END
           WHERE id = $1::uuid AND status <> 'resolved'
           RETURNING *
         ), logged AS (
           INSERT INTO chatbot_incident_events (id, incident_id, action, actor, note, created_at)
           SELECT $6::uuid, id, $7, $3, COALESCE($4, 'Incident acknowledged'), $5::timestamptz
           FROM updated
         )
         SELECT * FROM updated`,
        [
          input.id,
          isResolve ? "resolved" : "acknowledged",
          update.owner,
          isResolve ? update.resolution : null,
          input.updatedAt.toISOString(),
          randomUUID(),
          update.action === "resolve" ? "resolved" : "acknowledged",
        ],
      );
      return rows[0] ? incidentFromRow(rows[0]) : null;
    },

    async pruneEvents(before) {
      const rows = await sql.query(
        `WITH deleted AS (
           DELETE FROM chatbot_operational_events WHERE occurred_at < $1::timestamptz RETURNING id
         ) SELECT COUNT(*) AS deleted FROM deleted`,
        [before.toISOString()],
      );
      return Math.trunc(z.object({ deleted: CountSchema }).parse(rows[0]).deleted);
    },
  };
}

let store: OperationsStore | null = null;

export function getOperationsStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresOperationsStore(getSqlExecutor(environment));
  return store;
}
