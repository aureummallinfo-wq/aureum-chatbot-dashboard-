import { z } from "zod";

export const OPERATIONS_VERSION = "aureum-operations-2026-11-30.v2" as const;
export const OPERATIONS_WINDOW_MINUTES = 15 as const;
export const OPERATIONS_EVENT_RETENTION_DAYS = 30 as const;

export const OperationNameSchema = z.enum([
  "chat.answer",
  "conversation.create",
  "conversation.turn",
  "conversation.transcript",
  "conversation.close",
  "crm.outbox.drain",
]);

export type OperationName = z.infer<typeof OperationNameSchema>;

export const OperationOutcomeSchema = z.enum(["success", "client_error", "server_error"]);

export const OperationalEventSchema = z.object({
  operation: OperationNameSchema,
  method: z.enum(["GET", "POST", "DELETE"]),
  statusCode: z.number().int().min(100).max(599),
  durationMs: z.number().int().nonnegative().max(300_000),
  outcome: OperationOutcomeSchema,
  occurredAt: z.coerce.date(),
  agentContext: z.enum(["tagged", "not_applicable", "unavailable"]),
  agentVersionId: z.uuid().nullable(),
  agentVersion: z.string().min(3).max(80).nullable(),
});

export type OperationalEvent = z.infer<typeof OperationalEventSchema>;

export const OperationMetricSchema = z.object({
  operation: OperationNameSchema,
  requests: z.number().int().nonnegative(),
  clientErrors: z.number().int().nonnegative(),
  serverErrors: z.number().int().nonnegative(),
  p95DurationMs: z.number().int().nonnegative().nullable(),
});

export const OperationalSnapshotSchema = z.object({
  operationsVersion: z.literal(OPERATIONS_VERSION),
  generatedAt: z.iso.datetime(),
  window: z.object({
    minutes: z.number().int().positive(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
  }),
  requests: z.object({
    total: z.number().int().nonnegative(),
    clientErrors: z.number().int().nonnegative(),
    serverErrors: z.number().int().nonnegative(),
    serverErrorRate: z.number().min(0).max(1),
    byOperation: z.array(OperationMetricSchema),
  }),
  answers: z.object({
    completed: z.number().int().nonnegative(),
    model: z.number().int().nonnegative(),
    deterministic: z.number().int().nonnegative(),
    deterministicFallback: z.number().int().nonnegative(),
    fallbackRate: z.number().min(0).max(1),
  }),
  sessions: z.object({
    active: z.number().int().nonnegative(),
    stuckTurns: z.number().int().nonnegative(),
  }),
  crm: z.object({
    pending: z.number().int().nonnegative(),
    processing: z.number().int().nonnegative(),
    succeeded: z.number().int().nonnegative(),
    dead: z.number().int().nonnegative(),
    staleProcessing: z.number().int().nonnegative(),
    oldestPendingAgeMinutes: z.number().nonnegative().nullable(),
  }),
  incidents: z.object({
    open: z.number().int().nonnegative(),
    acknowledged: z.number().int().nonnegative(),
  }),
});

export type OperationalSnapshot = z.infer<typeof OperationalSnapshotSchema>;

export const AlertSeveritySchema = z.enum(["p1", "p2", "p3", "p4"]);

export const OperationalAlertSchema = z.object({
  code: z.string().regex(/^[a-z0-9_]{3,80}$/),
  severity: AlertSeveritySchema,
  summary: z.string().min(5).max(240),
  details: z.array(z.string().min(3).max(240)).min(1).max(8),
});

export type OperationalAlert = z.infer<typeof OperationalAlertSchema>;

export const IncidentStatusSchema = z.enum(["open", "acknowledged", "resolved"]);

export const OperationalIncidentSchema = z.object({
  id: z.uuid(),
  fingerprint: z.string().min(3).max(160),
  source: z.enum(["monitor", "manual"]),
  severity: AlertSeveritySchema,
  status: IncidentStatusSchema,
  summary: z.string().min(5).max(240),
  details: z.array(z.string()).max(8),
  occurrences: z.number().int().positive(),
  owner: z.string().min(2).max(120).nullable(),
  resolution: z.string().min(3).max(1_000).nullable(),
  firstDetectedAt: z.iso.datetime(),
  lastDetectedAt: z.iso.datetime(),
  acknowledgedAt: z.iso.datetime().nullable(),
  resolvedAt: z.iso.datetime().nullable(),
});

export type OperationalIncident = z.infer<typeof OperationalIncidentSchema>;

export const IncidentUpdateSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("acknowledge"),
    owner: z.string().trim().min(2).max(120),
  }),
  z.object({
    action: z.literal("resolve"),
    owner: z.string().trim().min(2).max(120),
    resolution: z.string().trim().min(10).max(1_000),
  }),
]);

export type IncidentUpdate = z.infer<typeof IncidentUpdateSchema>;

export type OperationsStore = {
  recordEvent(event: OperationalEvent): Promise<void>;
  snapshot(input: { now: Date; windowMinutes: number; staleTurnBefore: Date }): Promise<OperationalSnapshot>;
  upsertMonitorIncident(input: { alert: OperationalAlert; detectedAt: Date }): Promise<OperationalIncident>;
  listIncidents(input: { status: "active" | "all" | z.infer<typeof IncidentStatusSchema>; limit: number }): Promise<OperationalIncident[]>;
  updateIncident(input: { id: string; update: IncidentUpdate; updatedAt: Date }): Promise<OperationalIncident | null>;
  pruneEvents(before: Date): Promise<number>;
};
