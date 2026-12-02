import { describe, expect, it, vi } from "vitest";
import { outcomeForStatus, withOperationalEvent } from "@/lib/operations/observer";

describe("privacy-safe operational observation", () => {
  it("classifies response outcomes", () => {
    expect(outcomeForStatus(201)).toBe("success");
    expect(outcomeForStatus(429)).toBe("client_error");
    expect(outcomeForStatus(503)).toBe("server_error");
  });

  it("records only bounded operational metadata", async () => {
    const recordEvent = vi.fn(async () => undefined);
    const timestamps = [
      new Date("2026-11-30T08:00:00.000Z"),
      new Date("2026-11-30T08:00:00.125Z"),
    ];
    const response = await withOperationalEvent({
      operation: "conversation.create",
      method: "POST",
      handler: async () => new Response(null, { status: 201 }),
      store: { recordEvent },
      now: () => timestamps.shift() ?? new Date("2026-11-30T08:00:00.125Z"),
    });

    expect(response.status).toBe(201);
    expect(recordEvent).toHaveBeenCalledWith({
      operation: "conversation.create",
      method: "POST",
      statusCode: 201,
      durationMs: 125,
      outcome: "success",
      occurredAt: new Date("2026-11-30T08:00:00.125Z"),
      agentContext: "not_applicable",
      agentVersionId: null,
      agentVersion: null,
    });
  });

  it("does not fail the user request if metric persistence fails", async () => {
    const response = await withOperationalEvent({
      operation: "conversation.turn",
      method: "POST",
      handler: async () => new Response(null, { status: 200 }),
      store: { recordEvent: vi.fn(async () => { throw new Error("database unavailable"); }) },
    });
    expect(response.status).toBe(200);
  });
});
