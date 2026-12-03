"use client";

import { useEffect, useState } from "react";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import styles from "./api-keys.module.css";

type Category = "ai" | "voice";
type ProviderState = "configured" | "needs_setup" | "disabled" | "online" | "offline" | "activation_gated" | "nonproduction_ready";
type Requirement = { name: string; envVar: string; kind: "credential" | "setting" | "identifier"; configured: boolean };
type Provider = {
  id: string;
  name: string;
  category: Category;
  state: ProviderState;
  active: boolean;
  detail: string;
  requirements: Requirement[];
  docsUrl?: string;
};
type Report = { checkedAt: string; providers: Provider[] };
type ErrorKind = "auth" | "forbidden" | "unavailable";
type LoadError = { kind: ErrorKind; message: string };
type CategoryFilter = "all" | Category;
type StateFilter = "all" | "ready" | "attention" | "inactive";

const ENVIRONMENT_URL = "https://vercel.com/aureummallinfo-6133/aureum-chatbot-dashboard/settings/environment-variables";
const readyStates: ProviderState[] = ["configured", "online", "nonproduction_ready"];
const attentionStates: ProviderState[] = ["needs_setup", "offline", "activation_gated"];
const validStates: ProviderState[] = [...readyStates, ...attentionStates, "disabled"];
const stateLabels: Record<ProviderState, string> = {
  configured: "Configured",
  needs_setup: "Needs setup",
  disabled: "Disabled",
  online: "Online",
  offline: "Offline",
  activation_gated: "Activation gated",
  nonproduction_ready: "Test ready",
};

function isReport(value: unknown): value is Report {
  if (!value || typeof value !== "object") return false;
  const report = value as Record<string, unknown>;
  if (typeof report.checkedAt !== "string" || Number.isNaN(Date.parse(report.checkedAt)) || !Array.isArray(report.providers)) return false;
  return report.providers.every((item) => {
    if (!item || typeof item !== "object") return false;
    const provider = item as Record<string, unknown>;
    return typeof provider.id === "string"
      && typeof provider.name === "string"
      && (provider.category === "ai" || provider.category === "voice")
      && validStates.includes(provider.state as ProviderState)
      && (provider.docsUrl === undefined || (typeof provider.docsUrl === "string" && provider.docsUrl.startsWith("https://")))
      && typeof provider.active === "boolean"
      && typeof provider.detail === "string"
      && Array.isArray(provider.requirements)
      && provider.requirements.every((entry) => {
        if (!entry || typeof entry !== "object") return false;
        const requirement = entry as Record<string, unknown>;
        return typeof requirement.name === "string"
          && typeof requirement.envVar === "string"
          && typeof requirement.configured === "boolean"
          && ["credential", "setting", "identifier"].includes(String(requirement.kind));
      });
  });
}

function stateClass(state: ProviderState, active: boolean) {
  if (!active && state === "needs_setup") return styles.muted;
  if (state === "offline") return styles.danger;
  if (attentionStates.includes(state)) return styles.warning;
  if (state === "disabled") return styles.muted;
  return styles.ready;
}

function statusScope(state: ProviderState) {
  if (state === "online" || state === "offline") return "Runtime check";
  if (state === "nonproduction_ready" || state === "activation_gated") return "Activation readiness";
  return "Configuration status";
}

function checkedTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Just checked";
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi",
  }).format(date) + " PKT";
}

export function ApiKeysDashboard({ embedded = false }: { embedded?: boolean }) {
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState<LoadError | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/dashboard/integrations", {
          cache: "no-store", signal: controller.signal,
        });
        const body: unknown = await response.json().catch(() => null);
        if (response.status === 401) throw { kind: "auth", message: "Your session has expired. Sign in to view integrations." } satisfies LoadError;
        if (response.status === 403) throw { kind: "forbidden", message: "Only workspace administrators can view integration configuration." } satisfies LoadError;
        if (!response.ok) throw { kind: "unavailable", message: "Provider status could not be loaded. Try again." } satisfies LoadError;
        if (!isReport(body)) throw { kind: "unavailable", message: "Provider status returned an incomplete response." } satisfies LoadError;
        if (!controller.signal.aborted) {
          setReport(body);
          setError(null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setReport(null);
          const known = cause && typeof cause === "object" && "kind" in cause ? cause as LoadError : null;
          setError(known ?? { kind: "unavailable", message: "Provider status could not be loaded. Try again." });
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 3000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function refresh() {
    setLoading(true);
    setError(null);
    setRevision((value) => value + 1);
  }

  async function copyName(name: string) {
    try {
      await navigator.clipboard.writeText(name);
      setFeedback("Copied " + name);
    } catch {
      setFeedback("Clipboard unavailable. Select and copy " + name + " manually.");
    }
  }

  const providers = report?.providers ?? [];
  const readyCount = providers.filter((item) => readyStates.includes(item.state)).length;
  const attentionCount = providers.filter((item) => item.active && attentionStates.includes(item.state)).length;
  const inactiveCount = providers.filter((item) => !item.active).length;
  const query = search.trim().toLowerCase();
  const visible = providers.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (stateFilter === "ready" && !readyStates.includes(item.state)) return false;
    if (stateFilter === "attention" && !(item.active && attentionStates.includes(item.state))) return false;
    if (stateFilter === "inactive" && item.active) return false;
    return !query || [item.name, item.detail, ...item.requirements.map((requirement) => requirement.envVar)]
      .some((value) => value.toLowerCase().includes(query));
  });

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <PageEyebrow>{embedded ? "DEPLOYMENT INTEGRATIONS" : "Integrations"}</PageEyebrow>
          {embedded ? <h2>Provider connections</h2> : <h1>Provider connections</h1>}
          <p>See which AI and voice services are configured for this shared deployment. Credentials stay on the server.</p>
        </div>
        {report ? <a className={styles.environmentAction} href={ENVIRONMENT_URL} target="_blank" rel="noopener noreferrer">
          Deployment settings <Icon name="arrow" size={16} />
        </a> : null}
      </header>

      {error ? (
        <section className={styles.errorPanel} role="alert">
          <span className={styles.errorIcon}><Icon name={error.kind === "forbidden" ? "lock" : "integration"} size={22} /></span>
          <div>
            <h2>{error.kind === "forbidden" ? "Access restricted" : error.kind === "auth" ? "Sign in required" : "Connections unavailable"}</h2>
            <p>{error.message}</p>
          </div>
          {error.kind === "auth"
            ? <a className={styles.retryAction} href="/login">Sign in</a>
            : error.kind === "unavailable"
              ? <button className={styles.retryAction} type="button" onClick={refresh}>Retry</button>
              : null}
        </section>
      ) : null}

      {loading && !report ? (
        <div className={styles.loadingPanel} role="status" aria-live="polite"><span className={styles.spinner} /> Checking provider configuration…</div>
      ) : report ? (
        <>
          <section className={styles.summary} aria-label="Integration summary">
            <div><span className={styles.summaryIcon}><Icon name="integration" size={18} /></span><strong>{providers.length}</strong><span>Providers</span></div>
            <div><span className={styles.summaryIcon + " " + styles.summaryReady}><Icon name="check" size={18} /></span><strong>{readyCount}</strong><span>Configured or ready</span></div>
            <div><span className={styles.summaryIcon + " " + styles.summaryWarning}><Icon name="settings" size={18} /></span><strong>{attentionCount}</strong><span>Setup or attention</span></div>
            <div><span className={styles.summaryIcon + " " + styles.summaryMuted}><Icon name="lock" size={18} /></span><strong>{inactiveCount}</strong><span>Inactive</span></div>
          </section>

          <div className={styles.toolbar}>
            <div className={styles.searchWrap}>
              <Icon name="integration" size={17} />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search provider or variable" aria-label="Search provider or environment variable" />
            </div>
            <div className={styles.filterGroup} role="group" aria-label="Provider category">
              {(["all", "ai", "voice"] as const).map((option) => (
                <button key={option} type="button" aria-pressed={category === option} className={category === option ? styles.filterActive : undefined} onClick={() => setCategory(option)}>
                  {option === "all" ? "All" : option === "ai" ? "AI" : "Voice"}
                </button>
              ))}
            </div>
            <label className={styles.selectWrap}>
              <span className="visuallyHidden">Filter connection status</span>
              <select value={stateFilter} onChange={(event) => setStateFilter(event.target.value as StateFilter)}>
                <option value="all">All statuses</option>
                <option value="ready">Configured / ready</option>
                <option value="attention">Setup / attention</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <button className={styles.refreshAction} type="button" onClick={refresh} disabled={loading}>
              <Icon name="integration" size={16} /> {loading ? "Checking…" : "Refresh"}
            </button>
          </div>

          <div className={styles.resultLine}>
            <span>{visible.length} of {providers.length} providers</span>
            <span>Shared deployment · Checked {checkedTime(report.checkedAt)}</span>
          </div>

          {visible.length ? (
            <section className={styles.grid} aria-label="Provider configuration">
              {visible.map((provider) => (
                <article className={styles.card} key={provider.id}>
                  <div className={styles.cardHeader}>
                    <span className={styles.providerIcon}><Icon name={provider.category === "voice" ? "voice" : "integration"} size={20} /></span>
                    <div className={styles.providerTitle}>
                      <span>{provider.category === "ai" ? "AI service" : "Voice service"}</span>
                      <h2>{provider.name}</h2>
                    </div>
                    <span className={styles.status + " " + stateClass(provider.state, provider.active)}><span />{!provider.active && provider.state === "needs_setup" ? "Not configured" : stateLabels[provider.state]}</span>
                  </div>
                  <p className={styles.detail}>{provider.detail}</p>
                  <span className={styles.scope}>{statusScope(provider.state)}</span>
                  <div className={styles.requirementHeader}><strong>Configuration</strong><span>{provider.requirements.filter((item) => item.configured).length}/{provider.requirements.length} set</span></div>
                  <ul className={styles.requirements}>
                    {provider.requirements.map((requirement) => (
                      <li key={requirement.envVar}>
                        <span className={requirement.configured ? styles.requirementSet : styles.requirementMissing} aria-label={requirement.configured ? "Set" : "Not set"}>
                          <Icon name={requirement.configured ? "check" : "lock"} size={14} />
                        </span>
                        <div><strong>{requirement.name}</strong><code>{requirement.envVar}</code></div>
                        <button type="button" className={styles.copyAction} onClick={() => void copyName(requirement.envVar)} aria-label={"Copy " + requirement.envVar} title={"Copy " + requirement.envVar}>
                          Copy
                        </button>
                      </li>
                    ))}
                  </ul>
                  {provider.docsUrl ? (
                    <a className={styles.docsAction} href={provider.docsUrl} target="_blank" rel="noopener noreferrer">
                      Provider docs <Icon name="arrow" size={15} />
                    </a>
                  ) : <span className={styles.noDocs}>Server-managed integration</span>}
                </article>
              ))}
            </section>
          ) : (
            <div className={styles.emptyPanel}>
              <Icon name="integration" size={24} />
              <h2>No matching providers</h2>
              <p>Adjust the search or status filters.</p>
              <button type="button" onClick={() => { setSearch(""); setCategory("all"); setStateFilter("all"); }}>Clear filters</button>
            </div>
          )}
          <p className={styles.footerNote}>Configuration means required values are present. Only states labeled Online or Offline include a live runtime check. Secret values are never shown here.</p>
        </>
      ) : null}
      <div className={styles.feedback + (feedback ? " " + styles.feedbackVisible : "")} role="status" aria-live="polite">{feedback}</div>
    </div>
  );
}
