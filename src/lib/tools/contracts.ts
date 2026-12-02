import { z } from "zod";

export const TOOL_REGISTRY_VERSION = "aureum-tool-registry-2026-12-01.v1" as const;
export const TOOL_WORKFLOW_VERSION = "aureum-tool-workflow.v1" as const;

export const ToolPhaseSchema = z.enum(["pre_session", "in_session", "post_session"]);
export type ToolPhase = z.infer<typeof ToolPhaseSchema>;

export const ToolFieldSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
  type: z.enum(["string", "number", "boolean", "string_array", "object"]),
  required: z.boolean(),
  description: z.string().trim().min(3).max(200),
});
export type ToolField = z.infer<typeof ToolFieldSchema>;

export const ToolDefinitionSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  displayName: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(400),
  category: z.enum(["session", "crm", "inventory", "sales", "outcome", "analytics"]),
  effect: z.enum(["read", "write"]),
  external: z.boolean(),
  allowedPhases: z.array(ToolPhaseSchema).min(1).max(3),
  input: z.array(ToolFieldSchema).max(30),
  output: z.array(ToolFieldSchema).max(30),
  outputAllowlist: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,62}$/)).max(30),
  transcriptVisibility: z.enum(["hidden", "summary"]),
  timeoutMs: z.number().int().min(50).max(15_000),
  concurrencyLimit: z.number().int().min(1).max(20),
  retry: z.object({ maxAttempts: z.number().int().min(1).max(4), retryOn: z.array(z.enum(["timeout", "retryable_error"])).max(2) }),
  circuit: z.object({ failureThreshold: z.number().int().min(2).max(20), resetAfterMs: z.number().int().min(1_000).max(300_000) }),
  idempotency: z.enum(["not_required", "required"]),
  consent: z.enum(["not_required", "contact_required"]),
  requiredPermission: z.string().regex(/^tools\.[a-z_]+$/),
  secretBinding: z.enum(["none", "server_reference_required"]),
  activation: z.enum(["local_ready", "integration_required"]),
});
export type ToolDefinition = z.infer<typeof ToolDefinitionSchema>;

export const ToolWorkflowNodeSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_-]{1,62}$/),
  toolRef: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+@\d+\.\d+\.\d+$/),
  phase: ToolPhaseSchema,
  dependsOn: z.array(z.string().regex(/^[a-z][a-z0-9_-]{1,62}$/)).max(12).default([]),
  input: z.record(z.string(), z.unknown()).default({}),
  idempotencyKey: z.string().trim().min(8).max(200).nullable().default(null),
});
export type ToolWorkflowNode = z.infer<typeof ToolWorkflowNodeSchema>;

export const ToolWorkflowPlanSchema = z.object({
  schemaVersion: z.literal(TOOL_WORKFLOW_VERSION),
  name: z.string().trim().min(3).max(120),
  nodes: z.array(ToolWorkflowNodeSchema).min(1).max(64),
});
export type ToolWorkflowPlan = z.infer<typeof ToolWorkflowPlanSchema>;

export const ToolNodeReceiptSchema = z.object({
  nodeId: z.string(),
  toolRef: z.string(),
  phase: ToolPhaseSchema,
  status: z.enum(["succeeded", "failed", "timed_out", "skipped"]),
  attempts: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
  output: z.record(z.string(), z.unknown()),
  errorCode: z.string().nullable(),
});
export type ToolNodeReceipt = z.infer<typeof ToolNodeReceiptSchema>;

export const ToolWorkflowReceiptSchema = z.object({
  registryVersion: z.literal(TOOL_REGISTRY_VERSION),
  workflowVersion: z.literal(TOOL_WORKFLOW_VERSION),
  mode: z.literal("test"),
  status: z.enum(["succeeded", "failed"]),
  receipts: z.array(ToolNodeReceiptSchema),
});
export type ToolWorkflowReceipt = z.infer<typeof ToolWorkflowReceiptSchema>;

