import type { SqlExecutor } from "@/lib/db/neon";
import type { OperationalSnapshot } from "@/lib/operations/contracts";
import {
  OPERATION_PERFORMANCE_BUDGETS,
  RELIABILITY_LIMITS,
  RELIABILITY_VERSION,
  evaluatePerformanceBreaches,
} from "@/lib/reliability/contracts";
import { withDeadline } from "@/lib/reliability/guard";

function errorCode(error: unknown, fallback: string) {
  return error && typeof error === "object" && "code" in error && typeof error.code === "string"
    ? error.code
    : fallback;
}

export async function runReliabilityStatus(options: {
  database: SqlExecutor;
  operationsSnapshot: () => Promise<OperationalSnapshot>;
  provider: () => unknown;
  conversationCapacity: () => unknown;
  now?: () => Date;
  clock?: () => number;
}) {
  const now = options.now?.() ?? new Date();
  const clock = options.clock ?? (() => performance.now());

  const databaseStarted = clock();
  const database = await withDeadline(
    () => options.database.query("SELECT 1 AS ok"),
    RELIABILITY_LIMITS.databaseCanaryTimeoutMs,
    "database_canary_timeout",
  ).then(
    (rows) => ({ ready: Boolean(rows[0] && typeof rows[0] === "object" && "ok" in rows[0] && rows[0].ok === 1), code: "database_canary_ready" }),
    (error) => ({ ready: false, code: errorCode(error, "database_canary_failed") }),
  );
  const databaseLatencyMs = Math.max(0, Math.round(clock() - databaseStarted));

  const telemetryStarted = clock();
  const telemetryResult = await withDeadline(
    () => options.operationsSnapshot(),
    RELIABILITY_LIMITS.telemetryTimeoutMs,
    "telemetry_snapshot_timeout",
  ).then(
    (snapshot) => ({ ready: true as const, code: "telemetry_snapshot_ready", snapshot }),
    (error) => ({ ready: false as const, code: errorCode(error, "telemetry_snapshot_failed"), snapshot: null }),
  );
  const telemetryLatencyMs = Math.max(0, Math.round(clock() - telemetryStarted));
  const breaches = telemetryResult.snapshot
    ? evaluatePerformanceBreaches(telemetryResult.snapshot.requests.byOperation)
    : [];
  const provider = options.provider() as {
    configured?: boolean;
    circuit?: { state?: string } | null;
  };
  const providerDegraded = provider.configured === true && provider.circuit?.state !== "closed";
  const criticalBreach = breaches.some((breach) => breach.severity === "critical");
  const warningBreach = breaches.some((breach) => breach.severity === "warning");
  const state = !database.ready
    ? "unavailable"
    : !telemetryResult.ready || criticalBreach || warningBreach || providerDegraded
      ? "degraded"
      : "ready";

  return {
    reliabilityVersion: RELIABILITY_VERSION,
    generatedAt: now.toISOString(),
    state,
    available: database.ready,
    healthy: state === "ready",
    database: { ...database, latencyMs: databaseLatencyMs, timeoutMs: RELIABILITY_LIMITS.databaseCanaryTimeoutMs },
    telemetry: {
      ready: telemetryResult.ready,
      code: telemetryResult.code,
      latencyMs: telemetryLatencyMs,
      timeoutMs: RELIABILITY_LIMITS.telemetryTimeoutMs,
      window: telemetryResult.snapshot?.window ?? null,
    },
    performance: {
      budgets: OPERATION_PERFORMANCE_BUDGETS,
      breaches,
    },
    capacity: {
      conversationTurns: options.conversationCapacity(),
      model: provider,
    },
  } as const;
}
