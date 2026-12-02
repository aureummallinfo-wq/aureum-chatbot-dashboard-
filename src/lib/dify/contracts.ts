import { z } from "zod";

export const DifyChatInputSchema = z.object({
  query: z.string().trim().min(1).max(2_000),
  user: z.string().trim().regex(/^[a-zA-Z0-9._:-]{8,128}$/),
  inputs: z.record(z.string(), z.unknown()).default({}),
  conversationId: z.uuid().nullable().optional(),
  workflowId: z.uuid().nullable().optional(),
});
export type DifyChatInput = z.infer<typeof DifyChatInputSchema>;

const DifyMetadataSchema = z.record(z.string(), z.unknown());

const DifyMessageResponseSchema = z.object({
  event: z.literal("message"),
  task_id: z.string().min(1),
  id: z.string().min(1),
  message_id: z.string().min(1),
  conversation_id: z.string().min(1),
  mode: z.string().min(1),
  answer: z.string(),
  metadata: DifyMetadataSchema,
  created_at: z.number().int().nonnegative(),
}).passthrough();

const DifyPausedResponseSchema = z.object({
  event: z.literal("workflow_paused"),
  task_id: z.string().min(1),
  id: z.string().min(1),
  message_id: z.string().min(1),
  conversation_id: z.string().min(1),
  mode: z.string().min(1),
  answer: z.string(),
  metadata: DifyMetadataSchema,
  created_at: z.number().int().nonnegative(),
  workflow_run_id: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
}).passthrough();

export const DifyChatBlockingResponseSchema = z.discriminatedUnion("event", [
  DifyMessageResponseSchema,
  DifyPausedResponseSchema,
]);
export type DifyChatBlockingResponse = z.infer<typeof DifyChatBlockingResponseSchema>;

export const DifyParametersSchema = z.object({
  opening_statement: z.string().nullable().optional(),
  suggested_questions: z.array(z.string()),
  user_input_form: z.array(z.record(z.string(), z.unknown())),
  system_parameters: z.record(z.string(), z.unknown()),
}).passthrough();
export type DifyParameters = z.infer<typeof DifyParametersSchema>;

export const DifyErrorResponseSchema = z.object({
  code: z.string().max(120).optional(),
  message: z.string().max(500).optional(),
  status: z.number().int().optional(),
}).passthrough();

export const DifyEngineStatusSchema = z.object({
  enabled: z.boolean(),
  configured: z.boolean(),
  ready: z.boolean(),
  code: z.enum(["disabled", "ready", "configuration_error", "authentication_error", "rate_limited", "timeout", "unavailable", "invalid_response"]),
  latencyMs: z.number().int().nonnegative().nullable(),
  httpStatus: z.number().int().nullable(),
});
export type DifyEngineStatus = z.infer<typeof DifyEngineStatusSchema>;
