import { describe, expect, it, vi } from "vitest";
import { OPERATIONS_VERSION, type OperationalSnapshot } from "@/lib/operations/contracts";
import {
  RELIABILITY_LIMITS,
  evaluatePerformanceBreaches,
} from "@/lib/reliability/contracts";
import {
  ReliabilityCircuitOpenError,
  ReliabilityOverloadError,
  createBulkhead,
  createCircuitBreaker,
  withDeadline,
} from "@/lib/reliability/guard";
import { runReliabilityStatus } from "@/lib/reliability/status";

function snapshot(): OperationalSnapshot {
  return {
    operationsVersion: OPERATIONS_VERSION,
    generatedAt: "2026-11-30T10:00:00.000Z",
    window: { minutes: 15, from: "2026-11-30T09:45:00.000Z", to: "2026-11-30T10:00:00.000Z" },
    requests: {
      total: 20, clientErrors: 0, serverErrors: 0, serverErrorRate: 0,
      byOperation: [{ operation: "conversation.turn", requests: 20, clientErrors: 0, serverErrors: 0, p95DurationMs: 900 }],
    },
    answers: { completed: 20, model: 10, deterministic: 10, deterministicFallback: 0, fallbackRate: 0 },
    sessions: { active: 3, stuckTurns: 0 },
    crm: { pending: 0, processing: 0, succeeded: 4, dead: 0, staleProcessing: 0, oldestPendingAgeMinutes: null },
    incidents: { open: 0, acknowledged: 0 },
  };
}

describe("Goal 12 reliability controls", () => {
  it("bounds active and queued work and rejects excess load", async () => {
    const bulkhead = createBulkhead({ name: "test", maxConcurrent: 1, maxQueued: 1, overloadCode: "test_overload" });
    let releaseFirst: (() => void) | undefined;
    const first = bulkhead.run(() => new Promise<void>((resolve) => { releaseFirst = resolve; }));
    const second = bulkhead.run(async () => "second");
    await expect(bulkhead.run(async () => "third")).rejects.toBeInstanceOf(ReliabilityOverloadError);
    expect(bulkhead.snapshot()).toMatchObject({ active: 1, queued: 1 });
    releaseFirst?.();
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBe("second");
  });

  it("opens a dependency circuit and permits one recovery probe", async () => {
    let time = 0;
    const breaker = createCircuitBreaker({ name: "provider", failureThreshold: 2, resetAfterMs: 100, now: () => time });
    await expect(breaker.run(async () => { throw new Error("one"); })).rejects.toThrow("one");
    await expect(breaker.run(async () => { throw new Error("two"); })).rejects.toThrow("two");
    await expect(breaker.run(async () => "blocked")).rejects.toBeInstanceOf(ReliabilityCircuitOpenError);
    expect(breaker.snapshot().state).toBe("open");
    time = 101;
    await expect(breaker.run(async () => "recovered")).resolves.toBe("recovered");
    expect(breaker.snapshot()).toMatchObject({ state: "closed", consecutiveFailures: 0 });
  });

  it("aborts and rejects work that exceeds its deadline", async () => {
    const task = vi.fn((signal: AbortSignal) => new Promise<void>((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }));
    await expect(withDeadline(task, 5, "test_timeout")).rejects.toMatchObject({ code: "test_timeout" });
    expect(task).toHaveBeenCalledOnce();
  });

  it("evaluates each operation against its own p95 budget", () => {
    expect(evaluatePerformanceBreaches([
      { operation: "conversation.create", p95DurationMs: 1_200 },
      { operation: "crm.outbox.drain", p95DurationMs: 1_200 },
    ])).toEqual([expect.objectContaining({ operation: "conversation.create", severity: "warning" })]);
  });

  it("reports a redacted ready state for healthy dependencies", async () => {
    const report = await runReliabilityStatus({
      database: { query: async () => [{ ok: 1 }] },
      operationsSnapshot: async () => snapshot(),
      provider: () => ({ configured: false, model: null, circuit: null, capacity: null, timeoutMs: RELIABILITY_LIMITS.openAiTimeoutMs }),
      conversationCapacity: () => ({ name: "turns", active: 0, queued: 0, maxConcurrent: 20, maxQueued: 20 }),
      now: () => new Date("2026-11-30T10:00:00.000Z"),
      clock: (() => { let value = 0; return () => value += 5; })(),
    });
    expect(report).toMatchObject({ state: "ready", available: true, healthy: true });
    expect(report.performance.breaches).toEqual([]);
    expect(JSON.stringify(report)).not.toMatch(/password|apiKey|databaseUrl/i);
  });
});
