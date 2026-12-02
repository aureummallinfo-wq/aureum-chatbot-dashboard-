import "server-only";
import { getDifyEngineStatus, getDifyKnowledgeStatus } from "@/lib/dify/status";
import { getVoiceReadiness } from "@/lib/voice/readiness";

type Requirement = {
  name: string;
  envVar: string;
  kind: "credential" | "setting" | "identifier";
  configured: boolean;
};
type ProviderState = "configured" | "needs_setup" | "disabled" | "online" | "offline" | "activation_gated" | "nonproduction_ready";
export type IntegrationProvider = {
  id: string;
  name: string;
  category: "ai" | "voice";
  state: ProviderState;
  active: boolean;
  detail: string;
  requirements: Requirement[];
  docsUrl?: string;
};
export type IntegrationStatus = {
  checkedAt: string;
  providers: IntegrationProvider[];
};

type Dependencies = {
  environment?: NodeJS.ProcessEnv;
  now?: () => Date;
  difyEngine?: typeof getDifyEngineStatus;
  difyKnowledge?: typeof getDifyKnowledgeStatus;
  voiceReadiness?: typeof getVoiceReadiness;
};

const has = (value: string | undefined) => Boolean(value?.trim());
function isHttpsEndpoint(value: string | undefined) {
  try { return new URL(value ?? "").protocol === "https:"; } catch { return false; }
}

export async function getIntegrationStatus(options: Dependencies = {}): Promise<IntegrationStatus> {
  const environment = options.environment ?? process.env;
  const now = options.now ?? (() => new Date());
  const difyEnabled = environment.DIFY_ENABLED?.trim().toLowerCase() === "true";
  const voiceEnabled = environment.VOICE_ENABLED?.trim().toLowerCase() === "true";
  const openAIKey = has(environment.OPENAI_API_KEY);
  const openAIModel = has(environment.OPENAI_MODEL);
  const openAIConfigured = openAIKey && openAIModel;
  const openAISelected = openAIKey || openAIModel;

  const providers: IntegrationProvider[] = [{
    id: "openai",
    name: "OpenAI",
    category: "ai",
    state: openAIConfigured ? "configured" : "needs_setup",
    active: openAISelected,
    detail: openAIConfigured
      ? "Model credentials are present. A live provider connection has not been verified."
      : "Optional model enhancement is not configured; approved fallback responses remain available.",
    requirements: [
      { name: "API key", envVar: "OPENAI_API_KEY", kind: "credential", configured: openAIKey },
      { name: "Model", envVar: "OPENAI_MODEL", kind: "setting", configured: openAIModel },
    ],
    docsUrl: "https://platform.openai.com/api-keys",
  }];

  const difyEngineRequirements: Requirement[] = [
    { name: "Engine enabled", envVar: "DIFY_ENABLED", kind: "setting", configured: difyEnabled },
    { name: "Private endpoint", envVar: "DIFY_INTERNAL_BASE_URL", kind: "setting", configured: has(environment.DIFY_INTERNAL_BASE_URL) },
    { name: "App API key", envVar: "DIFY_AUREUM_APP_API_KEY", kind: "credential", configured: has(environment.DIFY_AUREUM_APP_API_KEY) },
  ];
  let engineState: ProviderState = "disabled";
  let engineDetail = "Optional Dify orchestration is disabled.";
  if (difyEnabled) {
    try {
      const status = await (options.difyEngine ?? getDifyEngineStatus)({ environment });
      engineState = status.state === "online" ? "online"
        : status.state === "offline" ? "offline"
          : "needs_setup";
      engineDetail = engineState === "online" ? "Private engine responded to a bounded status check."
        : engineState === "offline" ? "Configured engine did not respond to the status check."
          : "Complete or correct the private engine settings.";
    } catch {
      engineState = "offline";
      engineDetail = "Private engine status is temporarily unavailable.";
    }
  }
  providers.push({
    id: "dify",
    name: "Dify engine",
    category: "ai",
    state: engineState,
    active: difyEnabled,
    detail: engineDetail,
    requirements: difyEngineRequirements,
    docsUrl: "https://docs.dify.ai",
  });

  const difyKnowledge = (options.difyKnowledge ?? getDifyKnowledgeStatus)(environment);
  const knowledgeConfigured = difyKnowledge.state === "configured";
  providers.push({
    id: "dify-knowledge",
    name: "Dify knowledge",
    category: "ai",
    state: !difyEnabled ? "disabled" : knowledgeConfigured ? "configured" : "needs_setup",
    active: difyEnabled && (has(environment.DIFY_KNOWLEDGE_API_KEY) || has(environment.DIFY_AUREUM_DATASET_ID)),
    detail: !difyEnabled ? "Knowledge sync is inactive while Dify is disabled."
      : knowledgeConfigured ? "Dataset credentials are present; sync is not live-tested here."
        : "Optional dataset sync needs its API key and dataset ID.",
    requirements: [
      { name: "Knowledge API key", envVar: "DIFY_KNOWLEDGE_API_KEY", kind: "credential", configured: has(environment.DIFY_KNOWLEDGE_API_KEY) },
      { name: "Dataset ID", envVar: "DIFY_AUREUM_DATASET_ID", kind: "identifier", configured: has(environment.DIFY_AUREUM_DATASET_ID) },
    ],
    docsUrl: "https://docs.dify.ai",
  });

  const voiceRequirements: Requirement[] = [
    { name: "Voice enabled", envVar: "VOICE_ENABLED", kind: "setting", configured: voiceEnabled },
    { name: "Provider selected", envVar: "VOICE_PROVIDER", kind: "setting", configured: has(environment.VOICE_PROVIDER) && environment.VOICE_PROVIDER?.trim() !== "unselected" },
    { name: "HTTPS endpoint", envVar: "VOICE_PROVIDER_ENDPOINT", kind: "setting", configured: isHttpsEndpoint(environment.VOICE_PROVIDER_ENDPOINT) },
    { name: "Provider secret", envVar: "VOICE_PROVIDER_SECRET", kind: "credential", configured: (environment.VOICE_PROVIDER_SECRET?.trim().length ?? 0) >= 24 },
    { name: "Legal approval", envVar: "VOICE_LEGAL_APPROVAL_ID", kind: "identifier", configured: has(environment.VOICE_LEGAL_APPROVAL_ID) },
    { name: "Disclosure version", envVar: "VOICE_DISCLOSURE_VERSION", kind: "identifier", configured: has(environment.VOICE_DISCLOSURE_VERSION) },
    { name: "Test number", envVar: "VOICE_TEST_NUMBER_E164", kind: "setting", configured: has(environment.VOICE_TEST_NUMBER_E164) },
    { name: "Test budget", envVar: "VOICE_MONTHLY_TEST_BUDGET_PKR", kind: "setting", configured: Number(environment.VOICE_MONTHLY_TEST_BUDGET_PKR) > 0 },
    { name: "Callback fallback", envVar: "VOICE_BACKUP_CALLBACK_E164", kind: "setting", configured: has(environment.VOICE_BACKUP_CALLBACK_E164) },
  ];
  let voiceState: ProviderState = "disabled";
  let voiceDetail = "Optional voice channel is disabled.";
  if (voiceEnabled) {
    const status = (options.voiceReadiness ?? getVoiceReadiness)(environment);
    voiceState = status.state === "nonproduction_ready" ? "nonproduction_ready" : "activation_gated";
    voiceDetail = voiceState === "nonproduction_ready"
      ? "Non-production voice gates are satisfied; staff controls remain gated."
      : "Voice activation gates need attention before testing.";
  }
  providers.push({
    id: "voice",
    name: "Voice provider",
    category: "voice",
    state: voiceState,
    active: voiceEnabled,
    detail: voiceDetail,
    requirements: voiceRequirements,
  });

  return { checkedAt: now().toISOString(), providers };
}
