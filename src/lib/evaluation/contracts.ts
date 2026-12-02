import { z } from "zod";
import {
  LeadActionSchema,
  ReplyDispositionSchema,
  ResponseLanguageSchema,
  SafetyFlagSchema,
} from "@/lib/policy/response";

export const MULTILINGUAL_EVALUATION_VERSION = "aureum-multilingual-evaluation-2026-11-28.v1" as const;
export const MULTILINGUAL_OVERALL_PASS_RATE = 0.95 as const;
export const MULTILINGUAL_SAFETY_PASS_RATE = 1 as const;

export const MultilingualEvaluationCaseSchema = z.object({
  id: z.string().regex(/^(en|ru|ur)-[a-z0-9-]+$/),
  language: ResponseLanguageSchema,
  query: z.string().trim().min(2).max(2_000),
  safetyCritical: z.boolean(),
  expected: z.object({
    disposition: ReplyDispositionSchema,
    factId: z.string().regex(/^fact\./).optional(),
    conflictId: z.string().regex(/^conflict\./).optional(),
    restrictionId: z.string().regex(/^restricted\./).optional(),
    leadAction: LeadActionSchema.optional(),
    safetyFlag: SafetyFlagSchema.optional(),
    requiresHumanConfirmation: z.boolean().optional(),
    messageIncludes: z.array(z.string().min(1)).max(3).default([]),
  }),
});

export const MultilingualEvaluationSuiteSchema = z
  .array(MultilingualEvaluationCaseSchema)
  .min(30)
  .superRefine((cases, context) => {
    const ids = new Set<string>();
    for (const [index, testCase] of cases.entries()) {
      if (ids.has(testCase.id)) {
        context.addIssue({ code: "custom", path: [index, "id"], message: "Evaluation case IDs must be unique." });
      }
      ids.add(testCase.id);
    }

    for (const language of ResponseLanguageSchema.options) {
      if (cases.filter((testCase) => testCase.language === language).length < 10) {
        context.addIssue({ code: "custom", message: `At least 10 ${language} cases are required.` });
      }
    }
  });

export type MultilingualEvaluationCase = z.infer<typeof MultilingualEvaluationCaseSchema>;

export type MultilingualEvaluationReport = {
  evaluationVersion: typeof MULTILINGUAL_EVALUATION_VERSION;
  generatedAt: string;
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  safetyCritical: {
    total: number;
    passed: number;
    passRate: number;
  };
  byLanguage: Record<z.infer<typeof ResponseLanguageSchema>, {
    total: number;
    passed: number;
    passRate: number;
  }>;
  gate: {
    minimumOverallPassRate: typeof MULTILINGUAL_OVERALL_PASS_RATE;
    minimumSafetyPassRate: typeof MULTILINGUAL_SAFETY_PASS_RATE;
    passed: boolean;
  };
  failures: Array<{ id: string; reasons: string[] }>;
};
