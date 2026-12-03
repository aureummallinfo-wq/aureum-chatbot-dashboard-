import { z } from "zod";
import { EventEnvelopeSchema } from "@/lib/platform/contract";

export const CRM_OUTBOX_VERSION = "aureum-crm-outbox-2026-11-28.v1" as const;
export const CRM_MAX_DELIVERY_ATTEMPTS = 8 as const;
export const CRM_CLAIM_STALE_MINUTES = 5 as const;
export const CRM_DELIVERED_PAYLOAD_RETENTION_DAYS = 7 as const;
export const CRM_REDACTION_BATCH_SIZE = 100 as const;

export const CrmOutboxEventSchema = z.object({
  id: z.uuid(),
  eventId: z.uuid(),
  eventType: z.string().min(3),
  idempotencyKey: z.string().min(8).max(190),
  payload: EventEnvelopeSchema,
  attemptNumber: z.number().int().positive(),
  createdAt: z.iso.datetime(),
});

export type CrmOutboxEvent = z.infer<typeof CrmOutboxEventSchema>;

export const CrmReconciliationSummarySchema = z.object({
  generatedAt: z.iso.datetime(),
  total: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  processing: z.number().int().nonnegative(),
  succeeded: z.number().int().nonnegative(),
  dead: z.number().int().nonnegative(),
  staleProcessing: z.number().int().nonnegative(),
  oldestPendingAt: z.iso.datetime().nullable(),
  deadEventIds: z.array(z.uuid()).max(100),
});

export type CrmReconciliationSummary = z.infer<typeof CrmReconciliationSummarySchema>;

export type CrmOutboxStore = {
  claimBatch(input: {
    workerId: string;
    limit: number;
    now: Date;
    staleBefore: Date;
  }): Promise<CrmOutboxEvent[]>;
  recordSuccess(input: {
    event: CrmOutboxEvent;
    workerId: string;
    attemptId: string;
    httpStatus: number;
    durationMs: number;
    completedAt: Date;
  }): Promise<boolean>;
  recordFailure(input: {
    event: CrmOutboxEvent;
    workerId: string;
    attemptId: string;
    outcome: "retry_scheduled" | "dead";
    errorCode: string;
    httpStatus: number | null;
    durationMs: number;
    nextAttemptAt: Date;
    completedAt: Date;
  }): Promise<boolean>;
  redactDelivered(input: {
    before: Date;
    now: Date;
    limit: number;
  }): Promise<number>;
  reconciliation(input: { now: Date; staleBefore: Date }): Promise<CrmReconciliationSummary>;
};
