import { describe, expect, it, vi } from "vitest";
import { OPERATIONS_VERSION, type OperationalSnapshot, type OperationsStore } from "@/lib/operations/contracts";
import { buildOperationalReview, evaluateOperationalAlerts, runOperationalMonitor } from "@/lib/operations/monitor";

function snapshot(overrides: Partial<OperationalSnapshot> = {}): OperationalSnapshot {
  return {
    operationsVersion: OPERATIONS_VERSION,
    generatedAt: "2026-11-30T08:00:00.000Z",
    window: {
      minutes: 15,
      from: "2026-11-30T07:45:00.000Z",
      to: "2026-11-30T08:00:00.000Z",
    },
    requests: {
      total: 40,
      clientErrors: 2,
      serverErrors: 0,
      serverErrorRate: 0,
      byOperation: [{
        operation: "conversation.turn",
        requests: 40,
        clientErrors: 2,
        serverErrors: 0,
        p95DurationMs: 900,
      }],
    },
    answers: {
      completed: 30,
      model: 20,
      deterministic: 10,
      deterministicFallback: 0,
      fallbackRate: 0,
    },
    sessions: { active: 5, stuckTurns: 0 },
    crm: {
      pending: 0,
      processing: 0,
      succeeded: 12,
      dead: 0,
      staleProcessing: 0,
      oldestPendingAgeMinutes: null,
    },
    incidents: { open: 0, acknowledged: 0 },
    ...overrides,
  };
}

describe("Goal 09 operational monitor", () => {
  it("reports a healthy review when no threshold is breached", () => {
    const current = snapshot();
    const alerts = evaluateOperationalAlerts(current);
    expect(alerts).toEqual([]);
    expect(buildOperationalReview(current, alerts).decision).toBe("proceed");
  });

  it("creates critical alerts for server errors, stuck turns, and CRM failures", () => {
    const current = snapshot({
      requests: {
        ...snapshot().requests,
        serverErrors: 4,
        serverErrorRate: 0.1,
        byOperation: [{
          operation: "conversation.turn",
          requests: 40,
          clientErrors: 0,
          serverErrors: 4,
          p95DurationMs: 9_200,
        }],
      },
      sessions: { active: 5, stuckTurns: 2 },
      crm: {
        pending: 2,
        processing: 1,
        succeeded: 8,
        dead: 1,
        staleProcessing: 1,
        oldestPendingAgeMinutes: 14,
      },
    });
    const alerts = evaluateOperationalAlerts(current);
    expect(alerts.map((item) => item.code)).toEqual(expect.arrayContaining([
      "server_error_rate_critical",
      "request_latency_critical",
      "stuck_conversation_turns",
      "crm_dead_letter_events",
      "crm_stale_processing",
      "crm_backlog_age_critical",
    ]));
    expect(buildOperationalReview(current, alerts).decision).toBe("hold");
  });

  it("does not rate-alert on an undersized traffic sample", () => {
    const current = snapshot({
      requests: {
        total: 2,
        clientErrors: 0,
        serverErrors: 2,
        serverErrorRate: 1,
        byOperation: [{
          operation: "chat.answer",
          requests: 2,
          clientErrors: 0,
          serverErrors: 2,
          p95DurationMs: 200,
        }],
      },
    });
    expect(evaluateOperationalAlerts(current).some((item) => item.code.startsWith("server_error_rate"))).toBe(false);
  });

  it("deduplicates alerts through the store and prunes expired events", async () => {
    const current = snapshot({ sessions: { active: 2, stuckTurns: 1 } });
    const upsertMonitorIncident = vi.fn(async ({ alert, detectedAt }) => ({
      id: "33333333-3333-4333-8333-333333333333",
      fingerprint: `monitor:${alert.code}`,
      source: "monitor" as const,
      severity: alert.severity,
      status: "open" as const,
      summary: alert.summary,
      details: alert.details,
      occurrences: 1,
      owner: null,
      resolution: null,
      firstDetectedAt: detectedAt.toISOString(),
      lastDetectedAt: detectedAt.toISOString(),
      acknowledgedAt: null,
      resolvedAt: null,
    }));
    const store = {
      snapshot: vi.fn(async () => current),
      upsertMonitorIncident,
      pruneEvents: vi.fn(async () => 7),
      recordEvent: vi.fn(),
      listIncidents: vi.fn(),
      updateIncident: vi.fn(),
    } as unknown as OperationsStore;

    const result = await runOperationalMonitor({
      store,
      now: () => new Date("2026-11-30T08:00:00.000Z"),
    });

    expect(result.decision).toBe("hold");
    expect(result.maintenance.prunedEvents).toBe(7);
    expect(upsertMonitorIncident).toHaveBeenCalledOnce();
    expect(upsertMonitorIncident.mock.calls[0][0].alert.code).toBe("stuck_conversation_turns");
  });
});
