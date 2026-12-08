import Link from "next/link";
import { DashboardShell, PageEyebrow } from "@/components/dashboard-shell";
import { getWorkspace } from "@/lib/auth/workspace";
import { listDocuments, type KnowledgeDocument } from "@/lib/knowledge/db";
import { KnowledgeUpload } from "./knowledge-upload";
import styles from "./knowledge.module.css";

export const dynamic = "force-dynamic";

const categoryLabels: Record<string, string> = {
  general: "General",
  "real-estate": "Real Estate & Properties",
  services: "Services & Amenities",
  company: "Company & Brand",
  policies: "Policies & Legal",
  faq: "FAQs & Common Questions",
  promotions: "Promotions & Offers",
};

export default async function KnowledgePage() {
  const { workspaceId } = await getWorkspace();
  let documents: KnowledgeDocument[] | null = null;
  try {
    documents = await listDocuments(workspaceId);
  } catch {
    // Keep the upload workflow visible. The library fetch will show its own error.
  }

  const ready = documents?.filter((document) => document.status === "ready").length ?? 0;
  const processing = documents?.filter((document) => document.status === "processing").length ?? 0;
  const failed = documents?.filter((document) => document.status === "error").length ?? 0;
  const chunks = documents?.reduce((total, document) => total + Number(document.chunk_count || 0), 0) ?? 0;
  const categories = documents
    ? Object.entries(
        documents.reduce<Record<string, number>>((counts, document) => {
          const key = document.category || "general";
          counts[key] = (counts[key] ?? 0) + 1;
          return counts;
        }, {}),
      ).sort((a, b) => b[1] - a[1])
    : [];
  const initialDocuments = documents?.map((document) => ({
    id: document.id,
    title: document.title,
    category: document.category,
    file_name: document.file_name,
    file_type: document.file_type,
    chunk_count: document.chunk_count,
    status: document.status,
    created_at: document.created_at,
  }));

  return (
    <DashboardShell active="knowledge">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <header className={styles.hero}>
          <div>
            <PageEyebrow>AI Studio / Knowledge</PageEyebrow>
            <h1>Knowledge library</h1>
            <p>Upload source documents, track processing, and keep the facts used in chatbot replies current.</p>
          </div>
          <div className={styles.heroActions}>
            <Link className="button buttonSecondary" href="/studio">AI Studio</Link>
            <a className="button buttonPrimary" href="#upload">Add document</a>
          </div>
        </header>

        <section className={styles.summary} aria-label="Knowledge status">
          <div className={styles.summaryCard}>
            <span>Documents</span>
            <strong>{documents === null ? "-" : documents.length}</strong>
            <small>In this workspace</small>
          </div>
          <div className={styles.summaryCard}>
            <span>Ready</span>
            <strong>{documents === null ? "-" : ready}</strong>
            <small>Available to retrieval</small>
          </div>
          <div className={styles.summaryCard}>
            <span>Processing / failed</span>
            <strong className={failed > 0 ? styles.attention : undefined}>
              {documents === null ? "-" : `${processing} / ${failed}`}
            </strong>
            <small>Review failed uploads</small>
          </div>
          <div className={styles.summaryCard}>
            <span>Text chunks</span>
            <strong>{documents === null ? "-" : chunks}</strong>
            <small>Stored across documents</small>
          </div>
        </section>

        {documents === null && (
          <div className={`${styles.notice} ${styles.errorNotice}`} role="alert">
            Knowledge status is temporarily unavailable. Try refreshing this page; the document library below will show the current API result.
          </div>
        )}
        {failed > 0 && (
          <div className={styles.notice} role="status">
            {failed} document{failed === 1 ? "" : "s"} could not be processed. Remove failed entries and upload a corrected file.
          </div>
        )}

        <div className={styles.layout}>
          <section className={styles.panel} aria-labelledby="upload-heading" id="upload">
            <div className={styles.panelHeader}>
              <div>
                <h2 id="upload-heading">Documents</h2>
                <p>Add a file to this workspace and manage the stored library below.</p>
              </div>
              <span className="statusBadge statusNeutral"><span />Workspace scoped</span>
            </div>
            <KnowledgeUpload initialDocuments={initialDocuments} />
          </section>

          <aside className={styles.aside} aria-label="Knowledge details">
            <section className={styles.panel} aria-labelledby="categories-heading">
              <h2 id="categories-heading">Categories in use</h2>
              {documents === null ? (
                <p className={styles.emptyNote}>Category counts are unavailable.</p>
              ) : categories.length === 0 ? (
                <p className={styles.emptyNote}>Categories appear after your first upload.</p>
              ) : (
                <ul className={styles.categoryList}>
                  {categories.map(([category, count]) => (
                    <li key={category}>
                      <span title={categoryLabels[category] ?? category}>{categoryLabels[category] ?? category}</span>
                      <strong>{count}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className={styles.panel} aria-labelledby="quality-heading">
              <h2 id="quality-heading">Before using an answer</h2>
              <ol className={styles.checklist}>
                <li>Prefer Markdown or plain text for clear source facts.</li>
                <li>Check the text in PDF and Word files; extraction may miss content.</li>
                <li>Update prices and availability when the source changes.</li>
              </ol>
            </section>
          </aside>
        </div>
      </main>
    </DashboardShell>
  );
}

