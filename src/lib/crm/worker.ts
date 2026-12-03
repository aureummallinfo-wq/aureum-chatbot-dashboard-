import { randomUUID } from "node:crypto";
import {
  CRM_CLAIM_STALE_MINUTES,
  CRM_DELIVERED_PAYLOAD_RETENTION_DAYS,
  CRM_MAX_DELIVERY_ATTEMPTS,
  CRM_REDACTION_BATCH_SIZE,
  type CrmOutboxStore,
} from "@/lib/crm/contracts";
import { CrmDeliveryError, type CrmDeliveryClient } from "@/lib/crm/delivery";

export const CRM_RETRY_DELAYS_SECONDS = [60, 300, 900, 3_600, 14_400, 43_200, 86_400] as const;

export async function mapWithConcurrency<Input, Output>(
  items: readonly Input[],
  concurrency: number,
  handler: (item: Input, index: number) => Promise<Output>,
) {
  const results = new Array<Output>(items.length);
  let nextIndex = 0;
  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await handler(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker));
  return results;
}

export function nextCrmAttemptAt(attemptNumber: number, now: Date) {
  const index = Math.max(0, Math.min(attemptNumber - 1, CRM_RETRY_DELAYS_SECONDS.length - 1));
  return new Date(now.getTime() + CRM_RETRY_DELAYS_SECONDS[index] * 1_000);
}

function deliveryError(error: unknown) {
  if (error instanceof CrmDeliveryError) return error;
  return new CrmDeliveryError("crm_delivery_exception", true);
}

export function createCrmOutboxWorker(options: {
  store: CrmOutboxStore;
  delivery: CrmDeliveryClient;
  now?: () => Date;
  id?: () => string;
  batchSize?: number;
  concurrency?: number;
}) {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? randomUUID;
  const batchSize = Math.max(1, Math.min(options.batchSize ?? 20, 50));
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 4, 8));

  return async function drain() {
    const claimedAt = now();
    const workerId = id();
    const events = await options.store.claimBatch({
      workerId,
      limit: batchSize,
      now: claimedAt,
      staleBefore: new Date(claimedAt.getTime() - CRM_CLAIM_STALE_MINUTES * 60_000),
    });
    const results = await mapWithConcurrency(events, concurrency, async (event) => {
      const startedAt = now();
      let delivered: { httpStatus: number };
      try {
        delivered = await options.delivery.deliver(event);
      } catch (caught) {
        const error = deliveryError(caught);
        const completedAt = now();
        const dead = !error.retryable || event.attemptNumber >= CRM_MAX_DELIVERY_ATTEMPTS;
        const outcome = dead ? "dead" : "retry_scheduled";
        const recorded = await options.store.recordFailure({
          event,
          workerId,
          attemptId: id(),
          outcome,
          errorCode: error.code,
          httpStatus: error.httpStatus,
          durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
          nextAttemptAt: dead ? completedAt : nextCrmAttemptAt(event.attemptNumber, completedAt),
          completedAt,
        });
        if (!recorded) throw new Error("CRM outbox claim was lost before failure was recorded.");
        return { eventId: event.eventId, outcome };
      }

      const completedAt = now();
      const recorded = await options.store.recordSuccess({
        event,
        workerId,
        attemptId: id(),
        httpStatus: delivered.httpStatus,
        durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
        completedAt,
      });
      if (!recorded) throw new Error("CRM outbox claim was lost before success was recorded.");
      return { eventId: event.eventId, outcome: "succeeded" as const };
    });
    const redactionNow = now();
    const redacted = await options.store.redactDelivered({
      before: new Date(
        redactionNow.getTime() - CRM_DELIVERED_PAYLOAD_RETENTION_DAYS * 24 * 60 * 60 * 1_000,
      ),
      now: redactionNow,
      limit: CRM_REDACTION_BATCH_SIZE,
    });

    return {
      workerId,
      claimed: events.length,
      succeeded: results.filter((result) => result.outcome === "succeeded").length,
      retryScheduled: results.filter((result) => result.outcome === "retry_scheduled").length,
      dead: results.filter((result) => result.outcome === "dead").length,
      redacted,
      results,
    };
  };
}
