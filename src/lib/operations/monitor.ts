import {
  OPERATIONS_EVENT_RETENTION_DAYS,
  OPERATIONS_WINDOW_MINUTES,
  OperationalAlertSchema,
  type OperationalAlert,
  type OperationalSnapshot,
  type OperationsStore,
} from "@/lib/operations/contracts";
import { evaluatePerformanceBreaches } from "@/lib/reliability/contracts";

export const OPERATIONS_THRESHOLDS = {
  minimumRequestsForRateAlert: 20,
  warningServerErrorRate: 0.02,
  criticalServerErrorRate: 0.05,
  warningP95DurationMs: 4_000,
  criticalP95DurationMs: 8_000,
  minimumAnswersForFallbackAlert: 10,
  warningFallbackRate: 0.2,
  criticalFallbackRate: 0.5,
  warningCrmPendingAgeMinutes: 5,
  criticalCrmPendingAgeMinutes: 10,
} as const;

function alert(input: OperationalAlert) {
  return OperationalAlertSchema.parse(input);
}

export function evaluateOperationalAlerts(snapshot: OperationalSnapshot) {
  const alerts: OperationalAlert[] = [];

  if (snapshot.requests.total >= OPERATIONS_THRESHOLDS.minimumRequestsForRateAlert) {
    if (snapshot.requests.serverErrorRate >= OPERATIONS_THRESHOLDS.criticalServerErrorRate) {
      alerts.push(alert({
        code: "server_error_rate_critical",
        severity: "p2",
        summary: "Public API server-error rate is above the critical threshold.",
        details: [`${(snapshot.requests.serverErrorRate * 100).toFixed(2)}% across ${snapshot.requests.total} requests in ${snapshot.window.minutes} minutes.`],
      }));
    } else if (snapshot.requests.serverErrorRate >= OPERATIONS_THRESHOLDS.warningServerErrorRate) {
      alerts.push(alert({
        code: "server_error_rate_warning",
        severity: "p3",
        summary: "Public API server-error rate is above the warning threshold.",
        details: [`${(snapshot.requests.serverErrorRate * 100).toFixed(2)}% across ${snapshot.requests.total} requests in ${snapshot.window.minutes} minutes.`],
      }));
    }
  }

  const performanceBreach = evaluatePerformanceBreaches(snapshot.requests.byOperation)[0];
  if (performanceBreach) {
    if (performanceBreach.severity === "critical") {
      alerts.push(alert({
        code: "request_latency_critical",
        severity: "p2",
        summary: "A public operation has critical p95 latency.",
        details: [`${performanceBreach.operation} p95 is ${performanceBreach.observedP95Ms} ms; critical budget is ${performanceBreach.budgetP95Ms} ms.`],
      }));
    } else {
      alerts.push(alert({
        code: "request_latency_warning",
        severity: "p3",
        summary: "A public operation has elevated p95 latency.",
        details: [`${performanceBreach.operation} p95 is ${performanceBreach.observedP95Ms} ms; warning budget is ${performanceBreach.budgetP95Ms} ms.`],
      }));
    }
  }

  if (snapshot.answers.completed >= OPERATIONS_THRESHOLDS.minimumAnswersForFallbackAlert) {
    if (snapshot.answers.fallbackRate >= OPERATIONS_THRESHOLDS.criticalFallbackRate) {
      alerts.push(alert({
        code: "model_fallback_rate_critical",
        severity: "p2",
        summary: "Grounded model generation is falling back at a critical rate.",
        details: [`${(snapshot.answers.fallbackRate * 100).toFixed(2)}% of ${snapshot.answers.completed} completed answers used deterministic fallback.`],
      }));
    } else if (snapshot.answers.fallbackRate >= OPERATIONS_THRESHOLDS.warningFallbackRate) {
      alerts.push(alert({
        code: "model_fallback_rate_warning",
        severity: "p3",
        summary: "Grounded model generation fallback rate is elevated.",
        details: [`${(snapshot.answers.fallbackRate * 100).toFixed(2)}% of ${snapshot.answers.completed} completed answers used deterministic fallback.`],
      }));
    }
  }

  if (snapshot.sessions.stuckTurns > 0) {
    alerts.push(alert({
      code: "stuck_conversation_turns",
      severity: "p2",
      summary: "One or more conversation turns remain stuck in processing.",
      details: [`${snapshot.sessions.stuckTurns} turn(s) exceeded the claim timeout.`],
    }));
  }

  if (snapshot.crm.dead > 0) {
    alerts.push(alert({
      code: "crm_dead_letter_events",
      severity: "p2",
      summary: "CRM synchronization has dead-letter events requiring reconciliation.",
      details: [`${snapshot.crm.dead} event(s) are in the dead-letter state.`],
    }));
  }

  if (snapshot.crm.staleProcessing > 0) {
    alerts.push(alert({
      code: "crm_stale_processing",
      severity: "p2",
      summary: "CRM synchronization has stale processing claims.",
      details: [`${snapshot.crm.staleProcessing} event(s) have stale worker claims.`],
    }));
  }

  const pendingAge = snapshot.crm.oldestPendingAgeMinutes;
  if (pendingAge !== null && pendingAge >= OPERATIONS_THRESHOLDS.criticalCrmPendingAgeMinutes) {
    alerts.push(alert({
      code: "crm_backlog_age_critical",
      severity: "p2",
      summary: "The oldest CRM synchronization event exceeds the critical backlog age.",
      details: [`Oldest pending event age is ${pendingAge.toFixed(1)} minutes.`],
    }));
  } else if (pendingAge !== null && pendingAge >= OPERATIONS_THRESHOLDS.warningCrmPendingAgeMinutes) {
    alerts.push(alert({
      code: "crm_backlog_age_warning",
      severity: "p3",
      summary: "CRM synchronization backlog age is elevated.",
      details: [`Oldest pending event age is ${pendingAge.toFixed(1)} minutes.`],
    }));
  }

  return alerts;
}

export function buildOperationalReview(snapshot: OperationalSnapshot, alerts: OperationalAlert[]) {
  const hasCritical = alerts.some((item) => item.severity === "p1" || item.severity === "p2");
  const hasWarning = alerts.some((item) => item.severity === "p3");
  const insufficientTraffic = snapshot.requests.total === 0 && snapshot.answers.completed === 0;
  const decision = hasCritical ? "hold" : hasWarning ? "watch" : insufficientTraffic ? "observe" : "proceed";

  return {
    operationsVersion: snapshot.operationsVersion,
    generatedAt: snapshot.generatedAt,
    decision,
    decisionReason: hasCritical
      ? "Critical operational alerts require mitigation before traffic expands."
      : hasWarning
        ? "Warning alerts require an owner and continued observation."
        : insufficientTraffic
          ? "No production traffic sample is available; keep the controlled launch boundary."
          : "No threshold breach was detected in the current review window.",
    snapshot,
    alerts,
    requiredChecks: [
      "Review open and acknowledged incidents.",
      "Reconcile CRM dead-letter and stale events.",
      "Confirm multilingual and safety evaluation releases remain unchanged.",
      "Record the reviewer, decision, and follow-up owner in the operations log.",
    ],
  } as const;
}

export async function runOperationalMonitor(options: {
  store: OperationsStore;
  now?: () => Date;
}) {
  const now = options.now?.() ?? new Date();
  const snapshot = await options.store.snapshot({
    now,
    windowMinutes: OPERATIONS_WINDOW_MINUTES,
    staleTurnBefore: new Date(now.getTime() - 2 * 60_000),
  });
  const alerts = evaluateOperationalAlerts(snapshot);
  const incidents = [];
  for (const item of alerts) {
    incidents.push(await options.store.upsertMonitorIncident({ alert: item, detectedAt: now }));
  }
  const prunedEvents = await options.store.pruneEvents(
    new Date(now.getTime() - OPERATIONS_EVENT_RETENTION_DAYS * 24 * 60 * 60_000),
  );

  return {
    ...buildOperationalReview(snapshot, alerts),
    incidents,
    maintenance: { prunedEvents },
  };
}
