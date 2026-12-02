import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { PLATFORM_CONTRACT_VERSION } from "@/lib/platform/contract";
import type { CrmOutboxEvent } from "@/lib/crm/contracts";
import { createCrmDeliveryClient } from "@/lib/crm/delivery";

const secret = "test-crm-signing-secret-at-least-32-bytes";

const event: CrmOutboxEvent = {
  id: "11111111-1111-4111-8111-111111111111",
  eventId: "22222222-2222-4222-8222-222222222222",
  eventType: "lead.registered",
  idempotencyKey: "website:lead:33333333-3333-4333-8333-333333333333",
  attemptNumber: 1,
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

describe("CRM delivery client", () => {
  it("signs the exact JSON body and sends stable idempotency headers", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = String(init?.body);
      const expectedSignature = createHmac("sha256", secret).update(body, "utf8").digest("hex");
      const headers = new Headers(init?.headers);

      expect(body).toBe(JSON.stringify(event.payload));
      expect(headers.get("Idempotency-Key")).toBe(event.idempotencyKey);
      expect(headers.get("X-Aureum-Event-Id")).toBe(event.eventId);
      expect(headers.get("X-Aureum-Signature")).toBe(`sha256=${expectedSignature}`);
      return new Response(null, { status: 202 });
    });
    const client = createCrmDeliveryClient(
      { url: "https://crm.example.com/events", secret, timeoutMs: 1_000 },
      fetchImpl,
    );

    await expect(client.deliver(event)).resolves.toEqual({ httpStatus: 202 });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("classifies rate limits as retryable", async () => {
    const client = createCrmDeliveryClient(
      { url: "https://crm.example.com/events", secret, timeoutMs: 1_000 },
      async () => new Response(null, { status: 429 }),
    );

    await expect(client.deliver(event)).rejects.toMatchObject({
      code: "crm_http_429",
      retryable: true,
      httpStatus: 429,
    });
  });

  it("classifies other client errors as terminal", async () => {
    const client = createCrmDeliveryClient(
      { url: "https://crm.example.com/events", secret, timeoutMs: 1_000 },
      async () => new Response(null, { status: 400 }),
    );

    await expect(client.deliver(event)).rejects.toMatchObject({
      code: "crm_http_400",
      retryable: false,
      httpStatus: 400,
    });
  });
});
