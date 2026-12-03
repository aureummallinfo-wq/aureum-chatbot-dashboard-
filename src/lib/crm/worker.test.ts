import { describe, expect, it, vi } from "vitest";
import { PLATFORM_CONTRACT_VERSION } from "@/lib/platform/contract";
import type { CrmOutboxEvent, CrmOutboxStore } from "@/lib/crm/contracts";
import { CrmDeliveryError, type CrmDeliveryClient } from "@/lib/crm/delivery";
import { createCrmOutboxWorker } from "@/lib/crm/worker";

function outboxEvent(attemptNumber = 1): CrmOutboxEvent {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    eventId: "22222222-2222-4222-8222-222222222222",
    eventType: "lead.registered",
    idempotencyKey: "website:lead:33333333-3333-4333-8333-333333333333",
    attemptNumber,
    createdAt: "2026-11-28T10:00:00.000Z",
    payload: {
      contractVersion: PLATFORM_CONTRACT_VERSION,
      eventId: "22222222-2222-4222-8222-222222222222",
      eventType: "lead.registered",
      occurredAt: "2026-11-28T10:00:00.000Z",
      correlationId: "33333333-3333-4333-8333-333333333333",
      conversationId: "33333333-3333-4333-8333-333333333333",
      channel: "website",
      sequence: 1,
      idempotencyKey: "website:lead:33333333-3333-4333-8333-333333333333",
      payload: { leadState: "new" },
    },
  };
}

function setup(event: CrmOutboxEvent, delivery: CrmDeliveryClient) {
  const store: CrmOutboxStore = {
    claimBatch: vi.fn(async () => [event]),
    recordSuccess: vi.fn(async () => true),
    recordFailure: vi.fn(async () => true),
    redactDelivered: vi.fn(async () => 0),
    reconciliation: vi.fn(async () => ({
      generatedAt: "2026-11-28T10:00:00.000Z",
      total: 1,
      pending: 0,
      processing: 1,
      succeeded: 0,
      dead: 0,
      staleProcessing: 0,
      oldestPendingAt: null,
      deadEventIds: [],
    })),
  };
  let idIndex = 0;
  const ids = [
    "44444444-4444-4444-8444-444444444444",
    "55555555-5555-4555-8555-555555555555",
  ];
  const worker = createCrmOutboxWorker({
    store,
    delivery,
    now: () => new Date("2026-11-28T10:00:00.000Z"),
    id: () => ids[idIndex++],
  });
  return { store, worker };
}

describe("CRM outbox worker", () => {
  it("records a successful delivery", async () => {
    const { store, worker } = setup(outboxEvent(), { deliver: vi.fn(async () => ({ httpStatus: 204 })) });

    await expect(worker()).resolves.toMatchObject({ claimed: 1, succeeded: 1, retryScheduled: 0, dead: 0 });
    expect(store.recordSuccess).toHaveBeenCalledWith(expect.objectContaining({
      workerId: "44444444-4444-4444-8444-444444444444",
      httpStatus: 204,
    }));
    expect(store.recordFailure).not.toHaveBeenCalled();
    expect(store.redactDelivered).toHaveBeenCalledWith({
      before: new Date("2026-11-21T10:00:00.000Z"),
      now: new Date("2026-11-28T10:00:00.000Z"),
      limit: 100,
    });
  });

  it("leaves a delivered claim recoverable when success acknowledgement fails", async () => {
    const { store, worker } = setup(outboxEvent(), { deliver: vi.fn(async () => ({ httpStatus: 200 })) });
    vi.mocked(store.recordSuccess).mockResolvedValue(false);

    await expect(worker()).rejects.toThrow("CRM outbox claim was lost before success was recorded.");
    expect(store.recordFailure).not.toHaveBeenCalled();
  });

  it("schedules a retryable first failure 60 seconds later", async () => {
    const { store, worker } = setup(outboxEvent(), {
      deliver: vi.fn(async () => { throw new CrmDeliveryError("crm_http_503", true, 503); }),
    });

    await expect(worker()).resolves.toMatchObject({ retryScheduled: 1, dead: 0 });
    expect(store.recordFailure).toHaveBeenCalledWith(expect.objectContaining({
      outcome: "retry_scheduled",
      errorCode: "crm_http_503",
      httpStatus: 503,
      nextAttemptAt: new Date("2026-11-28T10:01:00.000Z"),
    }));
  });

  it("moves a non-retryable client error directly to dead", async () => {
    const { store, worker } = setup(outboxEvent(), {
      deliver: vi.fn(async () => { throw new CrmDeliveryError("crm_http_400", false, 400); }),
    });

    await expect(worker()).resolves.toMatchObject({ retryScheduled: 0, dead: 1 });
    expect(store.recordFailure).toHaveBeenCalledWith(expect.objectContaining({ outcome: "dead" }));
  });

  it("moves the eighth retryable failure to dead", async () => {
    const { store, worker } = setup(outboxEvent(8), {
      deliver: vi.fn(async () => { throw new CrmDeliveryError("crm_timeout", true); }),
    });

    await expect(worker()).resolves.toMatchObject({ retryScheduled: 0, dead: 1 });
    expect(store.recordFailure).toHaveBeenCalledWith(expect.objectContaining({ outcome: "dead" }));
  });
});
