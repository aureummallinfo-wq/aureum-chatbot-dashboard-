import "server-only";

import {
  VOICE_DEFAULT_ADAPTER_STATES,
  VOICE_GOVERNANCE_VERSION,
  VOICE_SAFETY_CONTRACT,
  VoiceReadinessSchema,
  type VoiceAdapterState,
} from "@/lib/voice/contracts";
import { voiceConfigFromEnvironment, voiceProviderConfigured } from "@/lib/voice/config";

export function getVoiceReadiness(
  environment: NodeJS.ProcessEnv = process.env,
  now: () => Date = () => new Date(),
) {
  let configurationValid = true;
  let config: ReturnType<typeof voiceConfigFromEnvironment>;
  try {
    config = voiceConfigFromEnvironment(environment);
  } catch {
    configurationValid = false;
    config = voiceConfigFromEnvironment({ NODE_ENV: environment.NODE_ENV ?? "production" });
  }
  const providerConfigured = voiceProviderConfigured(config);
  const gates = {
    legalApproval: Boolean(config.VOICE_LEGAL_APPROVAL_ID),
    disclosure: Boolean(config.VOICE_DISCLOSURE_VERSION),
    testNumber: Boolean(config.VOICE_TEST_NUMBER_E164),
    testBudget: config.VOICE_MONTHLY_TEST_BUDGET_PKR > 0,
    backupRouting: Boolean(config.VOICE_BACKUP_CALLBACK_E164),
    browserIdentity: false as const,
  };

  const activationBlockers: string[] = [];
  if (!configurationValid) activationBlockers.push("Correct invalid voice configuration before activation.");
  if (!providerConfigured) activationBlockers.push("Select and configure a server-side voice provider.");
  if (!gates.legalApproval) activationBlockers.push("Record legal and consent approval.");
  if (!gates.disclosure) activationBlockers.push("Approve the spoken recording and transcription disclosure.");
  if (!gates.testNumber) activationBlockers.push("Assign a non-production test number.");
  if (!gates.testBudget) activationBlockers.push("Set a bounded non-production call budget.");
  if (!gates.backupRouting) activationBlockers.push("Configure the callback fallback route.");
  activationBlockers.push("Connect approved browser identity before staff controls are enabled.");

  const nonproductionReady = configurationValid
    && config.VOICE_ENABLED
    && providerConfigured
    && gates.legalApproval
    && gates.disclosure
    && gates.testNumber
    && gates.testBudget
    && gates.backupRouting;

  const configuredState: VoiceAdapterState = nonproductionReady ? "nonproduction_ready" : "configured";
  const adapters = nonproductionReady
    ? {
        ...VOICE_DEFAULT_ADAPTER_STATES,
        web_voice: configuredState,
        callback_request: configuredState,
        inbound_phone: configuredState,
        sip_gateway: config.VOICE_PROVIDER === "custom_sip" ? configuredState : "planned" as const,
      }
    : VOICE_DEFAULT_ADAPTER_STATES;

  return VoiceReadinessSchema.parse({
    governanceVersion: VOICE_GOVERNANCE_VERSION,
    generatedAt: now().toISOString(),
    state: !configurationValid ? "activation_gated" : !config.VOICE_ENABLED ? "disabled" : nonproductionReady ? "nonproduction_ready" : "activation_gated",
    enabled: configurationValid && config.VOICE_ENABLED,
    configurationValid,
    provider: {
      selected: config.VOICE_PROVIDER !== "unselected",
      kind: config.VOICE_PROVIDER,
      configured: providerConfigured,
    },
    gates,
    adapters,
    media: {
      recording: config.VOICE_RECORDING_MODE,
      transcriptStorage: config.VOICE_TRANSCRIPT_STORAGE_MODE,
      disclosureVersion: config.VOICE_DISCLOSURE_VERSION,
    },
    runtime: {
      languages: ["English", "Urdu", "Roman Urdu"],
      components: ["speech recognition", "turn detection", "governed orchestration", "speech synthesis"],
      interruptionPolicy: VOICE_SAFETY_CONTRACT.interruptionPolicy,
      failurePolicy: VOICE_SAFETY_CONTRACT.failurePolicy,
      liveHumanTakeover: VOICE_SAFETY_CONTRACT.liveHumanTakeover,
    },
    activationBlockers: nonproductionReady ? ["Connect approved browser identity before staff controls are enabled."] : activationBlockers,
  });
}
