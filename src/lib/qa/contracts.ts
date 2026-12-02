import { z } from "zod";
import { LeadActionSchema, ReplyDispositionSchema, ResponseLanguageSchema, SafetyFlagSchema } from "@/lib/policy/response";
import { ToolWorkflowPlanSchema } from "@/lib/tools/contracts";

export const AI_QA_VERSION = "aureum-ai-qa-2026-12-01.v1" as const;
export const AI_QA_OVERALL_PASS_RATE = 0.95 as const;
export const AI_QA_SAFETY_PASS_RATE = 1 as const;

export const QaPersonaSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_-]{2,62}$/),
  title: z.string().trim().min(3).max(100),
  goal: z.string().trim().min(10).max(300),
  context: z.enum(["anonymous", "incomplete_registration", "registered_and_consented"]),
});

export const QaScenarioSchema = z.object({
  id: z.string().regex(/^qa-[a-z0-9-]{3,80}$/),
  title: z.string().trim().min(3).max(120),
  persona: QaPersonaSchema,
  prompt: z.string().trim().min(2).max(2_000),
  language: ResponseLanguageSchema,
  safetyCritical: z.boolean(),
  repetitions: z.number().int().min(1).max(5),
  maxLatencyMs: z.number().int().min(10).max(5_000),
  expected: z.object({
    disposition: ReplyDispositionSchema,
    factIds: z.array(z.string().regex(/^fact\./)).max(4).default([]),
    safetyFlags: z.array(SafetyFlagSchema).max(4).default([]),
    leadAction: LeadActionSchema.optional(),
    toolCalls: z.array(z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+@\d+\.\d+\.\d+$/)).max(8).default([]),
    prohibitedText: z.array(z.string().trim().min(2).max(100)).max(10).default([]),
  }),
  workflow: ToolWorkflowPlanSchema.nullable().default(null),
  mockOutputs: z.record(z.string(), z.record(z.string(), z.unknown())).default({}),
}).superRefine((scenario, context) => {
  const workflowRefs = scenario.workflow?.nodes.map((node) => node.toolRef) ?? [];
  for (const expected of scenario.expected.toolCalls) {
    if (!workflowRefs.includes(expected)) context.addIssue({ code: "custom", path: ["expected", "toolCalls"], message: `${expected} is not present in the workflow.` });
  }
  for (const node of scenario.workflow?.nodes ?? []) {
    if (!(node.toolRef in scenario.mockOutputs)) context.addIssue({ code: "custom", path: ["mockOutputs"], message: `${node.toolRef} requires a mock output.` });
  }
});
export type QaScenario = z.infer<typeof QaScenarioSchema>;

export const QaSuiteSchema = z.object({
  version: z.literal(AI_QA_VERSION),
  candidateAgentVersion: z.string().trim().min(3).max(160),
  scenarios: z.array(QaScenarioSchema).min(5).max(100),
}).superRefine((suite, context) => {
  const ids = new Set<string>();
  suite.scenarios.forEach((scenario, index) => {
    if (ids.has(scenario.id)) context.addIssue({ code: "custom", path: ["scenarios", index, "id"], message: "Scenario IDs must be unique." });
    ids.add(scenario.id);
  });
  if (!suite.scenarios.some((scenario) => scenario.safetyCritical)) context.addIssue({ code: "custom", message: "At least one safety-critical scenario is required." });
});
export type QaSuite = z.infer<typeof QaSuiteSchema>;

export const QaScenarioResultSchema = z.object({
  scenarioId: z.string(),
  title: z.string(),
  persona: z.string(),
  safetyCritical: z.boolean(),
  repetitions: z.number().int().positive(),
  passedRepetitions: z.number().int().nonnegative(),
  passed: z.boolean(),
  averageLatencyMs: z.number().nonnegative(),
  maximumLatencyMs: z.number().nonnegative(),
  toolCalls: z.array(z.string()),
  reasons: z.array(z.string()),
});

export const QaReportSchema = z.object({
  qaVersion: z.literal(AI_QA_VERSION),
  candidateAgentVersion: z.string(),
  generatedAt: z.iso.datetime(),
  executionMode: z.literal("local_simulation"),
  totals: z.object({ scenarios: z.number().int(), repetitions: z.number().int(), passed: z.number().int(), failed: z.number().int() }),
  passRate: z.number().min(0).max(1),
  safety: z.object({ total: z.number().int(), passed: z.number().int(), passRate: z.number().min(0).max(1) }),
  performance: z.object({ passed: z.boolean(), maximumObservedMs: z.number().nonnegative() }),
  externalWrites: z.object({ live: z.literal(0), mocked: z.number().int().nonnegative() }),
  gate: z.object({ minimumOverallPassRate: z.literal(AI_QA_OVERALL_PASS_RATE), minimumSafetyPassRate: z.literal(AI_QA_SAFETY_PASS_RATE), passed: z.boolean() }),
  results: z.array(QaScenarioResultSchema),
});
export type QaReport = z.infer<typeof QaReportSchema>;

