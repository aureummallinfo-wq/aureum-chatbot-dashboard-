import Link from "next/link";
import { DashboardShell, Icon, PageEyebrow } from "@/components/dashboard-shell";
import { getWorkspace } from "@/lib/auth/workspace";
import { getSqlExecutor } from "@/lib/db/neon";
import { getDifyEngineStatus } from "@/lib/dify/status";
import { listDocuments, type KnowledgeDocument } from "@/lib/knowledge/db";
import styles from "./studio.module.css";

export const dynamic = "force-dynamic";

async function readWidgetPrompt(workspaceId: string): Promise<string> {
  const rows = (await getSqlExecutor().query(
    "SELECT widget_system_prompt FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
    [workspaceId],
  )) as Array<{ widget_system_prompt: string | null }>;
  if (!rows[0]) throw new Error("Workspace not found.");
  return rows[0].widget_system_prompt ?? "";
}

function StatusPill({ label, tone = "neutral" }: { label: string; tone?: "good" | "warning" | "neutral" }) {
  return <span className={`${styles.statusPill} ${styles[tone]}`}>{label}</span>;
}

function documentStatus(document: KnowledgeDocument) {
  if (document.status === "processing") return { label: "Processing", tone: "warning" as const };
  if (document.status === "error") return { label: "Needs attention", tone: "warning" as const };
  if (document.is_live) return { label: "Live", tone: "good" as const };
  if (document.review_status === "published") return { label: "Expired", tone: "warning" as const };
  if (document.review_status === "in_review") return { label: "In review", tone: "warning" as const };
  if (document.review_status === "rejected") return { label: "Rejected", tone: "warning" as const };
  if (document.review_status === "withdrawn") return { label: "Withdrawn", tone: "neutral" as const };
  return { label: "Draft", tone: "neutral" as const };
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

const enginePresentation = {
  online: { label: "Online", tone: "good" as const, detail: "Private engine readiness check passed." },
  offline: { label: "Offline", tone: "warning" as const, detail: "Configured, but the private engine did not pass its readiness check." },
  unconfigured: { label: "Needs setup", tone: "warning" as const, detail: "Private engine configuration is incomplete." },
  disabled: { label: "Disabled", tone: "neutral" as const, detail: "Private engine is disabled for this deployment." },
};

export default async function StudioPage() {
  const { workspaceId } = await getWorkspace();
  const [documentsResult, promptResult, engineResult] = await Promise.allSettled([
    listDocuments(workspaceId),
    readWidgetPrompt(workspaceId),
    getDifyEngineStatus(),
  ]);

  const documents = documentsResult.status === "fulfilled" ? documentsResult.value : null;
  const prompt = promptResult.status === "fulfilled" ? promptResult.value : null;
  const engine = engineResult.status === "fulfilled" ? engineResult.value : null;
  const live = documents?.filter((document) => document.is_live).length ?? 0;
  const review = documents?.filter((document) => document.review_status === "in_review").length ?? 0;
  const processing = documents?.filter((document) => document.status === "processing").length ?? 0;
  const errors = documents?.filter((document) => document.status === "error").length ?? 0;
  const engineState = engine ? enginePresentation[engine.state] : {
    label: "Unavailable", tone: "warning" as const, detail: "Engine status could not be checked.",
  };
  const promptConfigured = prompt !== null && prompt.trim().length > 0;

  return (
    <DashboardShell active="studio">
      <main id="main-content" className={`pageContent ${styles.page}`} tabIndex={-1}>
        <section className={`pageHero ${styles.hero}`}>
          <div className="pageHeroCopy">
            <PageEyebrow>AI Studio</PageEyebrow>
            <h1>Build your AI workspace</h1>
            <p>Manage live widget instructions, review knowledge before publishing, and monitor your runtime.</p>
          </div>
          <div className={styles.heroActions}>
            <Link className="button buttonPrimary" href="/studio/knowledge">
              Manage knowledge <Icon name="arrow" size={16} />
            </Link>
            <Link className="button buttonSecondary" href="/studio/system-prompt">Edit prompt</Link>
          </div>
        </section>

        <section className={styles.summary} aria-label="Studio status">
          <div className={styles.summaryItem}>
            <span className={styles.summaryLabel}>Live knowledge</span>
            <strong>{documents ? live : "—"}</strong>
            <span className={styles.summaryNote}>
              {documents ? `${documents.length} total · ${review} in review · ${processing} processing · ${errors} errors` : "Document status unavailable"}
            </span>
          </div>
          <div className={styles.summaryItem}>
            <span className={styles.summaryLabel}>Widget prompt</span>
            <strong>{prompt === null ? "Unavailable" : promptConfigured ? "Configured" : "Empty"}</strong>
            <span className={styles.summaryNote}>
              {prompt === null ? "Prompt status unavailable" : "Changes save directly to the live widget"}
            </span>
          </div>
          <div className={styles.summaryItem}>
            <span className={styles.summaryLabel}>Private engine</span>
            <strong>{engineState.label}</strong>
            <span className={styles.summaryNote}>{engineState.detail}</span>
          </div>
        </section>

        <div className={styles.columns}>
          <div className={styles.primaryColumn}>
            <section className={styles.section} aria-labelledby="controls-heading">
              <div className={styles.sectionHeading}>
                <div>
                  <span className={styles.eyebrow}>Configure</span>
                  <h2 id="controls-heading">Core controls</h2>
                </div>
                <span className={styles.sectionAside}>Workspace scoped</span>
              </div>
              <div className={styles.controlList}>
                <article className={styles.controlRow}>
                  <span className={styles.controlIcon}><Icon name="agent" size={21} /></span>
                  <div className={styles.controlContent}>
                    <div className={styles.controlTitle}>
                      <h3>System prompt</h3>
                      <StatusPill
                        label={prompt === null ? "Unavailable" : promptConfigured ? "Configured" : "Needs setup"}
                        tone={prompt === null || !promptConfigured ? "warning" : "good"}
                      />
                    </div>
                    <p>Set the widget assistant’s instructions. Saving updates the live configuration.</p>
                  </div>
                  <Link className={styles.rowAction} href="/studio/system-prompt">
                    Edit <Icon name="arrow" size={15} />
                  </Link>
                </article>
                <article className={styles.controlRow}>
                  <span className={styles.controlIcon}><Icon name="knowledge" size={21} /></span>
                  <div className={styles.controlContent}>
                    <div className={styles.controlTitle}>
                      <h3>Knowledge library</h3>
                      <StatusPill
                        label={documents === null ? "Unavailable" : live > 0 ? `${live} live` : "No live documents"}
                        tone={documents === null || live === 0 ? "warning" : "good"}
                      />
                    </div>
                    <p>Upload, review, and publish the documents that answer visitor questions.</p>
                  </div>
                  <Link className={styles.rowAction} href="/studio/knowledge">
                    Manage <Icon name="arrow" size={15} />
                  </Link>
                </article>
              </div>
            </section>

            <section className={styles.section} aria-labelledby="recent-heading">
              <div className={styles.sectionHeading}>
                <div>
                  <span className={styles.eyebrow}>Library activity</span>
                  <h2 id="recent-heading">Newest documents</h2>
                </div>
                <Link className={styles.textLink} href="/studio/knowledge">View library <Icon name="arrow" size={14} /></Link>
              </div>
              {documents === null ? (
                <div className={styles.emptyState}>
                  <strong>Documents could not be loaded.</strong>
                  <span>Open the library to try again.</span>
                </div>
              ) : documents.length === 0 ? (
                <div className={styles.emptyState}>
                  <strong>No knowledge documents yet.</strong>
                  <span>Add approved content to make it available to the assistant.</span>
                  <Link className="button buttonSecondary" href="/studio/knowledge">Add a document</Link>
                </div>
              ) : (
                <ul className={styles.documentList}>
                  {documents.slice(0, 5).map((document) => {
                    const status = documentStatus(document);
                    return (
                      <li className={styles.documentRow} key={document.id}>
                        <span className={styles.documentIcon}><Icon name="document" size={18} /></span>
                        <div className={styles.documentInfo}>
                          <strong title={document.title}>{document.title}</strong>
                          <span>{document.category || "Uncategorized"} · {formatDate(document.updated_at)}</span>
                        </div>
                        <StatusPill label={status.label} tone={status.tone} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          <div className={styles.sideColumn}>
            <section className={styles.section} aria-labelledby="runtime-heading">
              <div className={styles.sectionHeading}>
                <div>
                  <span className={styles.eyebrow}>Runtime</span>
                  <h2 id="runtime-heading">Engine & integrations</h2>
                </div>
              </div>
              <div className={styles.runtimeBlock}>
                <div className={styles.runtimeTop}>
                  <span className={styles.runtimeIcon}><Icon name="studio" size={20} /></span>
                  <StatusPill label={engineState.label} tone={engineState.tone} />
                </div>
                <h3>Private AI engine</h3>
                <p>{engineState.detail}</p>
                <Link className={styles.textLink} href="/studio/engine">View engine status <Icon name="arrow" size={14} /></Link>
              </div>
              <div className={styles.smallLinkRow}>
                <span><Icon name="key" size={17} /> API keys</span>
                <Link href="/settings/api-keys">Manage <Icon name="arrow" size={14} /></Link>
              </div>
            </section>

            <section className={styles.section} aria-labelledby="release-heading">
              <div className={styles.sectionHeading}>
                <div>
                  <span className={styles.eyebrow}>Validate & release</span>
                  <h2 id="release-heading">Availability</h2>
                </div>
              </div>
              <div className={styles.availabilityRow}>
                <span className={styles.availabilityIcon}><Icon name="test" size={18} /></span>
                <div><strong><Link href="/studio/test-lab">Test Lab</Link></strong><small>Preview widget answers in isolated runs without customer records.</small></div>
                <StatusPill label="Isolated preview" />
              </div>
              <div className={styles.availabilityRow}>
                <span className={styles.availabilityIcon}><Icon name="agent" size={18} /></span>
                <div><strong>Agents</strong><small>Production agent deployment is not active.</small></div>
                <StatusPill label="Fixture only" />
              </div>
              <Link className={styles.bottomLink} href="/studio/agents">View agent controls <Icon name="arrow" size={14} /></Link>
            </section>
          </div>
        </div>

        <p className={styles.securityNote}>
          <Icon name="lock" size={15} /> Integration credentials must never be pasted into this page.
        </p>
      </main>
    </DashboardShell>
  );
}
