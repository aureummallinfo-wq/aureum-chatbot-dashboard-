import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";

export const dynamic = "force-dynamic";

type KeyConfig = {
  id: string;
  label: string;
  envVar: string;
  provider: string;
  description: string;
  docsUrl: string;
  category: "ai" | "voice" | "platform";
};

const keyConfigs: KeyConfig[] = [
  {
    id: "openai",
    label: "OpenAI API Key",
    envVar: "OPENAI_API_KEY",
    provider: "OpenAI",
    description: "Powers the core AI conversation engine — GPT models, embeddings, and vector search.",
    docsUrl: "https://platform.openai.com/api-keys",
    category: "ai",
  },
  {
    id: "openai-model",
    label: "OpenAI Model",
    envVar: "OPENAI_MODEL",
    provider: "OpenAI",
    description: "The specific model ID used for conversations (e.g. gpt-4o, gpt-4o-mini).",
    docsUrl: "https://platform.openai.com/docs/models",
    category: "ai",
  },
  {
    id: "openai-vector",
    label: "OpenAI Vector Store ID",
    envVar: "OPENAI_VECTOR_STORE_ID",
    provider: "OpenAI",
    description: "The vector store that holds your knowledge base for retrieval-augmented generation.",
    docsUrl: "https://platform.openai.com/docs/assistants/tools/file-search",
    category: "ai",
  },
  {
    id: "dify-app",
    label: "Dify App API Key",
    envVar: "DIFY_AUREUM_APP_API_KEY",
    provider: "Dify",
    description: "Application-level key for the private Dify orchestration engine.",
    docsUrl: "https://docs.dify.ai",
    category: "ai",
  },
  {
    id: "dify-knowledge",
    label: "Dify Knowledge API Key",
    envVar: "DIFY_KNOWLEDGE_API_KEY",
    provider: "Dify",
    description: "Dataset-level key for syncing knowledge into the Dify retrieval pipeline.",
    docsUrl: "https://docs.dify.ai",
    category: "ai",
  },
  {
    id: "retell",
    label: "Retell API Key",
    envVar: "RETELL_API_KEY",
    provider: "Retell",
    description: "Voice AI provider for phone calls, inbound routing, and real-time speech.",
    docsUrl: "https://docs.retellai.com",
    category: "voice",
  },
  {
    id: "retell-agent",
    label: "Retell Agent ID",
    envVar: "RETELL_AGENT_ID",
    provider: "Retell",
    description: "The specific Retell agent that handles Aureum voice conversations.",
    docsUrl: "https://docs.retellai.com",
    category: "voice",
  },
  {
    id: "internal-api",
    label: "Internal API Secret",
    envVar: "CHATBOT_INTERNAL_API_SECRET",
    provider: "Aureum",
    description: "Server-to-server authentication for internal API endpoints.",
    docsUrl: "",
    category: "platform",
  },
  {
    id: "operations",
    label: "Operations Secret",
    envVar: "CHATBOT_OPERATIONS_SECRET",
    provider: "Aureum",
    description: "Authenticates operational endpoints like health checks and admin actions.",
    docsUrl: "",
    category: "platform",
  },
  {
    id: "cron",
    label: "Cron Secret",
    envVar: "CRON_SECRET",
    provider: "Aureum",
    description: "Protects scheduled job endpoints from unauthorized invocation.",
    docsUrl: "",
    category: "platform",
  },
];

function getKeyStatus(envVar: string): { configured: boolean; masked: string } {
  const value = process.env[envVar]?.trim();
  if (!value) return { configured: false, masked: "" };
  if (value.length <= 8) return { configured: true, masked: "••••••••" };
  return { configured: true, masked: `${value.slice(0, 4)}${"•".repeat(12)}${value.slice(-4)}` };
}

const categoryLabels = {
  ai: { title: "AI Providers", description: "Keys that power your chatbot's intelligence — language models, embeddings, and orchestration." },
  voice: { title: "Voice & Telephony", description: "Keys for real-time voice AI, phone calls, and speech providers." },
  platform: { title: "Platform Secrets", description: "Internal authentication keys for server-to-server communication." },
} as const;

export default function ApiKeysPage() {
  const categories = ["ai", "voice", "platform"] as const;

  return (
    <DashboardShell active="apikeys">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Settings</PageEyebrow>
            <h1>API keys and integrations</h1>
            <p>
              Manage the provider keys that power your Aureum chatbot. All keys are stored server-side
              and never exposed to the browser.
            </p>
          </div>
          <div className="pageHeroActions">
            <span className="statusBadge statusSuccess"><span />Server-side only</span>
          </div>
        </section>

        <section className="securityBanner" aria-labelledby="keys-security-heading">
          <span className="securityBannerIcon"><Icon name="lock" size={21} /></span>
          <div>
            <p>Security boundary</p>
            <h2 id="keys-security-heading">All keys are environment variables — never in client code or browser storage.</h2>
            <span>Add keys to your <code>.env.local</code> file for development or to your hosting provider&apos;s environment settings for production.</span>
          </div>
          <span className="statusBadge statusSuccess"><span />No client exposure</span>
        </section>

        {categories.map((category) => {
          const keys = keyConfigs.filter((k) => k.category === category);
          const info = categoryLabels[category];
          const configuredCount = keys.filter((k) => getKeyStatus(k.envVar).configured).length;

          return (
            <section className="contentSection" key={category} aria-labelledby={`keys-${category}-heading`}>
              <SectionHeading
                eyebrow={info.title}
                title={info.title}
                description={info.description}
                action={<span className="sectionMeta">{configuredCount} / {keys.length} configured</span>}
                headingId={`keys-${category}-heading`}
              />
              <div className="apiKeyGrid">
                {keys.map((keyConfig) => {
                  const status = getKeyStatus(keyConfig.envVar);
                  return (
                    <article className="apiKeyCard" key={keyConfig.id}>
                      <div className="apiKeyCardHeader">
                        <div className="apiKeyIdentity">
                          <span className="apiKeyIcon"><Icon name="key" size={18} /></span>
                          <div>
                            <h3>{keyConfig.label}</h3>
                            <span className="apiKeyProvider">{keyConfig.provider}</span>
                          </div>
                        </div>
                        <span className={`statusBadge ${status.configured ? "statusSuccess" : "statusWarning"}`}>
                          <span />{status.configured ? "Configured" : "Not set"}
                        </span>
                      </div>
                      <p className="apiKeyDescription">{keyConfig.description}</p>
                      <div className="apiKeyFooter">
                        <code className="apiKeyEnvVar">{keyConfig.envVar}</code>
                        {status.configured && <code className="apiKeyMasked">{status.masked}</code>}
                      </div>
                      {keyConfig.docsUrl && (
                        <a className="apiKeyDocsLink" href={keyConfig.docsUrl} target="_blank" rel="noopener noreferrer">
                          Provider docs <Icon name="arrow" size={14} />
                        </a>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}

        <section className="contentSection" aria-labelledby="keys-howto-heading">
          <SectionHeading
            eyebrow="Setup guide"
            title="How to add API keys"
            description="Follow these steps to configure your keys safely."
            headingId="keys-howto-heading"
          />
          <div className="setupGuideGrid">
            <article className="setupStep">
              <span className="setupStepNumber">01</span>
              <h3>Create <code>.env.local</code></h3>
              <p>Copy <code>.env.example</code> to <code>.env.local</code> in your project root. This file is gitignored and safe for secrets.</p>
            </article>
            <article className="setupStep">
              <span className="setupStepNumber">02</span>
              <h3>Add your keys</h3>
              <p>Fill in the environment variable values from your provider dashboards. Each key is listed above with its exact variable name.</p>
            </article>
            <article className="setupStep">
              <span className="setupStepNumber">03</span>
              <h3>Restart the server</h3>
              <p>After changing <code>.env.local</code>, restart the dev server. For production, add keys to your hosting environment settings.</p>
            </article>
            <article className="setupStep">
              <span className="setupStepNumber">04</span>
              <h3>Verify on this page</h3>
              <p>Return here to confirm each key shows &quot;Configured&quot;. The masked preview confirms the key is loaded.</p>
            </article>
          </div>
        </section>
      </main>
    </DashboardShell>
  );
}
