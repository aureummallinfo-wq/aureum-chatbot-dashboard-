import { z } from "zod";
import { VoiceProviderSchema, VoiceStorageModeSchema } from "@/lib/voice/contracts";

const OptionalHttpsUrlSchema = z.union([z.literal(""), z.url()]).default("").transform((value, context) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") {
      context.addIssue({ code: "custom", message: "Voice provider endpoints must use HTTPS." });
      return z.NEVER;
    }
    return url.toString();
  } catch {
    context.addIssue({ code: "custom", message: "Voice provider endpoint is invalid." });
    return z.NEVER;
  }
});

const OptionalE164Schema = z.union([
  z.literal(""),
  z.string().regex(/^\+[1-9]\d{7,14}$/),
]).default("").transform((value) => value || null);

const OptionalApprovalSchema = z.union([
  z.literal(""),
  z.string().trim().regex(/^[A-Z0-9][A-Z0-9._-]{5,79}$/),
]).default("").transform((value) => value || null);

export const VoiceEnvironmentSchema = z.object({
  VOICE_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  VOICE_PROVIDER: VoiceProviderSchema.default("unselected"),
  VOICE_PROVIDER_ENDPOINT: OptionalHttpsUrlSchema,
  VOICE_PROVIDER_SECRET: z.string().trim().default(""),
  VOICE_LEGAL_APPROVAL_ID: OptionalApprovalSchema,
  VOICE_DISCLOSURE_VERSION: OptionalApprovalSchema,
  VOICE_TEST_NUMBER_E164: OptionalE164Schema,
  VOICE_BACKUP_CALLBACK_E164: OptionalE164Schema,
  VOICE_MONTHLY_TEST_BUDGET_PKR: z.coerce.number().int().min(0).max(100_000).default(0),
  VOICE_RECORDING_MODE: VoiceStorageModeSchema.default("disabled"),
  VOICE_TRANSCRIPT_STORAGE_MODE: VoiceStorageModeSchema.default("disabled"),
}).superRefine((value, context) => {
  const retentionApproved = value.VOICE_RECORDING_MODE === "approved"
    || value.VOICE_TRANSCRIPT_STORAGE_MODE === "approved";
  if (retentionApproved && (!value.VOICE_LEGAL_APPROVAL_ID || !value.VOICE_DISCLOSURE_VERSION)) {
    context.addIssue({
      code: "custom",
      path: ["VOICE_RECORDING_MODE"],
      message: "Media retention requires both legal approval and an approved disclosure version.",
    });
  }
});

export type VoiceConfig = z.infer<typeof VoiceEnvironmentSchema>;

export function voiceConfigFromEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  return VoiceEnvironmentSchema.parse(environment);
}

export function voiceProviderConfigured(config: VoiceConfig) {
  return config.VOICE_PROVIDER !== "unselected"
    && Boolean(config.VOICE_PROVIDER_ENDPOINT)
    && config.VOICE_PROVIDER_SECRET.length >= 24;
}
