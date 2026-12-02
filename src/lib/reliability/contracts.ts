import { z } from "zod";
import { OperationNameSchema, type OperationName } from "@/lib/operations/contracts";

export const RELIABILITY_VERSION = "aureum-reliability-2026-11-30.v1" as const;

export const RELIABILITY_LIMITS = {
  openAiTimeoutMs: 8_000,
  crmTimeoutMs: 10_000,
  databaseCanaryTimeoutMs: 2_000,
  telemetryTimeoutMs: 3_000,
  conversationTurnConcurrency: 20,
  conversationTurnQueue: 20,
  modelConcurrency: 8,
  modelQueue: 16,
  providerFailureThreshold: 3,
  providerResetAfterMs: 30_000,
  crmWorkerConcurrency: 4,
  crmWorkerBatchSize: 12,
  deterministicAnswerP95Ms: 100,
} as const;

export type OperationBudget = {
  warningP95Ms: number;
  criticalP95Ms: number;
};

export const OPERATION_PERFORMANCE_BUDGETS: Record<OperationName, OperationBudget> = {
  "chat.answer": { warningP95Ms: 4_000, criticalP95Ms: 8_000 },
  "conversation.create": { warningP95Ms: 1_000, criticalP95Ms: 2_500 },
  "conversation.turn": { warningP95Ms: 4_000, criticalP95Ms: 8_000 },
  "conversation.transcript": { warningP95Ms: 1_000, criticalP95Ms: 2_500 },
  "conversation.close": { warningP95Ms: 1_000, criticalP95Ms: 2_500 },
  "crm.outbox.drain": { warningP95Ms: 15_000, criticalP95Ms: 30_000 },
};

export const CapacitySnapshotSchema = z.object({
  name: z.string().min(3).max(80),
  active: z.number().int().nonnegative(),
  queued: z.number().int().nonnegative(),
  maxConcurrent: z.number().int().positive(),
  maxQueued: z.number().int().nonnegative(),
});
export type CapacitySnapshot = z.infer<typeof CapacitySnapshotSchema>;

export const PerformanceBreachSchema = z.object({
  operation: OperationNameSchema,
  severity: z.enum(["warning", "critical"]),
  observedP95Ms: z.number().int().nonnegative(),
  budgetP95Ms: z.number().int().positive(),
});
export type PerformanceBreach = z.infer<typeof PerformanceBreachSchema>;

export function evaluatePerformanceBreaches(
  metrics: Array<{ operation: OperationName; p95DurationMs: number | null }>,
) {
  const breaches: PerformanceBreach[] = [];
  for (const metric of metrics) {
    if (metric.p95DurationMs === null) continue;
    const budget = OPERATION_PERFORMANCE_BUDGETS[metric.operation];
    if (metric.p95DurationMs >= budget.criticalP95Ms) {
      breaches.push(PerformanceBreachSchema.parse({
        operation: metric.operation,
        severity: "critical",
        observedP95Ms: metric.p95DurationMs,
        budgetP95Ms: budget.criticalP95Ms,
      }));
    } else if (metric.p95DurationMs >= budget.warningP95Ms) {
      breaches.push(PerformanceBreachSchema.parse({
        operation: metric.operation,
        severity: "warning",
        observedP95Ms: metric.p95DurationMs,
        budgetP95Ms: budget.warningP95Ms,
      }));
    }
  }
  return breaches.sort((left, right) => right.observedP95Ms - left.observedP95Ms);
}
