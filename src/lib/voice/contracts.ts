import { z } from "zod";

export const VOICE_GOVERNANCE_VERSION = "aureum-voice-governance-2026-12-01.v1" as const;

export const VOICE_ADAPTERS = [
  "web_voice",
  "callback_request",
  "inbound_phone",
  "outbound_follow_up",
  "sip_gateway",
] as const;
export const VoiceAdapterSchema = z.enum(VOICE_ADAPTERS);

export const VoiceAdapterStateSchema = z.enum(["planned", "configured", "nonproduction_ready", "active"]);
export type VoiceAdapterState = z.infer<typeof VoiceAdapterStateSchema>;

export const VoiceProviderSchema = z.enum(["unselected", "managed_provider", "custom_sip"]);
export type VoiceProvider = z.infer<typeof VoiceProviderSchema>;

export const VoiceStorageModeSchema = z.enum(["disabled", "approved"]);
export type VoiceStorageMode = z.infer<typeof VoiceStorageModeSchema>;

export const VoiceReadinessSchema = z.object({
  governanceVersion: z.literal(VOICE_GOVERNANCE_VERSION),
  generatedAt: z.iso.datetime(),
  state: z.enum(["disabled", "activation_gated", "nonproduction_ready"]),
  enabled: z.boolean(),
  configurationValid: z.boolean(),
  provider: z.object({ selected: z.boolean(), kind: VoiceProviderSchema, configured: z.boolean() }),
  gates: z.object({
    legalApproval: z.boolean(),
    disclosure: z.boolean(),
    testNumber: z.boolean(),
    testBudget: z.boolean(),
    backupRouting: z.boolean(),
    browserIdentity: z.literal(false),
  }),
  adapters: z.record(VoiceAdapterSchema, VoiceAdapterStateSchema),
  media: z.object({
    recording: VoiceStorageModeSchema,
    transcriptStorage: VoiceStorageModeSchema,
    disclosureVersion: z.string().nullable(),
  }),
  runtime: z.object({
    languages: z.tuple([z.literal("English"), z.literal("Urdu"), z.literal("Roman Urdu")]),
    components: z.tuple([
      z.literal("speech recognition"),
      z.literal("turn detection"),
      z.literal("governed orchestration"),
      z.literal("speech synthesis"),
    ]),
    interruptionPolicy: z.literal("customer_can_interrupt"),
    failurePolicy: z.literal("offer_callback_or_end_safely"),
    liveHumanTakeover: z.literal(false),
  }),
  activationBlockers: z.array(z.string()).max(12),
});
export type VoiceReadiness = z.infer<typeof VoiceReadinessSchema>;

export const VOICE_DEFAULT_ADAPTER_STATES: Record<(typeof VOICE_ADAPTERS)[number], VoiceAdapterState> = {
  web_voice: "planned",
  callback_request: "planned",
  inbound_phone: "planned",
  outbound_follow_up: "planned",
  sip_gateway: "planned",
};

export const VOICE_SAFETY_CONTRACT = {
  recordingDefault: "disabled",
  transcriptStorageDefault: "disabled",
  liveHumanTakeover: false,
  outboundRequiresExplicitConsent: true,
  disclosureRequiredBeforeAudio: true,
  failClosedOnProviderError: true,
  failurePolicy: "offer_callback_or_end_safely",
  interruptionPolicy: "customer_can_interrupt",
} as const;
