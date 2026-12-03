"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./knowledge.module.css";

type ReviewStatus = "draft" | "in_review" | "published" | "rejected" | "withdrawn";
type Document = {
  id: string; title: string; category: string; file_name: string; file_type: string;
  chunk_count: number; status: "processing" | "ready" | "error";
  review_status: ReviewStatus; is_live: boolean; content?: string;
  uploaded_by: string | null; submitted_by: string | null; submitted_at: string | null;
  reviewed_by: string | null; reviewed_at: string | null; published_at: string | null;
  expires_at: string | null; review_note: string | null; created_at: string;
};
type ReviewEvent = { id: string; actor_user_id: string; actor_name: string | null; action: string; note: string | null; created_at: string };
type Detail = { document: Document; events: ReviewEvent[] };
type Action = "submit" | "publish" | "reject" | "withdraw";
type Filter = "all" | "review" | "live" | "draft" | "expired" | "attention";

const categories = [
  ["general", "General"], ["real-estate", "Real Estate & Properties"],
  ["services", "Services & Amenities"], ["company", "Company & Brand"],
  ["policies", "Policies & Legal"], ["faq", "FAQs & Common Questions"],
  ["promotions", "Promotions & Offers"],
];
const extensions = new Set(["md", "txt", "pdf", "docx"]);
const categoryLabel = (value: string) => categories.find(([id]) => id === value)?.[1] ?? value;
function actorLabel(id: string | null, events: ReviewEvent[]) {
  if (!id) return "Unknown member";
  const name = events.find((event) => event.actor_user_id === id && event.actor_name?.trim())?.actor_name?.trim();
  return name || "Member " + id.slice(0, 8);
}
function dateLabel(value: string | null, time = false) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en", time ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(date);
}
function utcDay(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function statusFor(document: Document) {
  if (document.status === "processing") return ["Processing", styles.processing];
  if (document.status === "error") return ["Failed", styles.failed];
  if (document.review_status === "published" && !document.is_live) return ["Expired", styles.expired];
  if (document.is_live) return ["Live", styles.ready];
  if (document.review_status === "in_review") return ["In review", styles.reviewing];
  if (document.review_status === "rejected") return ["Changes needed", styles.failed];
  if (document.review_status === "withdrawn") return ["Withdrawn", styles.neutral];
  return ["Draft", styles.neutral];
}
function matches(document: Document, filter: Filter) {
  switch (filter) {
    case "review": return document.status === "ready" && document.review_status === "in_review";
    case "live": return document.is_live;
    case "draft": return document.status === "ready" && (document.review_status === "draft" || document.review_status === "withdrawn");
    case "expired": return document.review_status === "published" && !document.is_live;
    case "attention": return document.status === "error" || document.review_status === "rejected";
    default: return true;
  }
}
function rank(document: Document) {
  if (matches(document, "review")) return 0;
  if (matches(document, "draft")) return 1;
  if (matches(document, "expired") || matches(document, "attention")) return 2;
  if (document.is_live) return 3;
  return 4;
}
const eventNames: Record<string, string> = {
  submit: "Submitted for review", publish: "Published to chatbot",
  reject: "Returned for changes", withdraw: "Withdrawn from chatbot",
};

export function KnowledgeUpload({ canManage, userId }: { canManage: boolean; userId: string }) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState<Action | "delete" | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [category, setCategory] = useState("general");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [bounds] = useState(() => ({ min: utcDay(1), max: utcDay(364), initial: utcDay(90) }));
  const [expiry, setExpiry] = useState(() => utcDay(90));
  const [rejectReason, setRejectReason] = useState("");
  const [withdrawReason, setWithdrawReason] = useState("");
  const [confirm, setConfirm] = useState<"reject" | "withdraw" | "delete" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const selectedRef = useRef<string | null>(null);
  const reviewPanel = useRef<HTMLElement>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/knowledge/documents", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.documents)) throw new Error(data.error || "Could not load documents.");
      setDocuments(data.documents);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load documents.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const response = await fetch("/api/knowledge/documents/" + encodeURIComponent(id), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.document || !Array.isArray(data.events)) throw new Error(data.error || "Could not load the preview.");
      if (selectedRef.current === id) setDetail(data as Detail);
    } catch (cause) {
      if (selectedRef.current === id) setDetailError(cause instanceof Error ? cause.message : "Could not load the preview.");
    } finally {
      if (selectedRef.current === id) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadDocuments(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDocuments]);
  useEffect(() => {
    if (!selectedId || !canManage) return;
    const timer = window.setTimeout(() => { void loadDetail(selectedId); }, 0);
    return () => window.clearTimeout(timer);
  }, [selectedId, canManage, loadDetail]);

  function select(id: string) {
    if (!canManage) return;
    selectedRef.current = id;
    setSelectedId(id);
    setDetail(null);
    setDetailError(null);
    setChecked(false);
    setConfirm(null);
    setRejectReason("");
    setWithdrawReason("");
    if (window.matchMedia("(max-width: 1150px)").matches) {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(() => {
        reviewPanel.current?.focus({ preventScroll: true });
        reviewPanel.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      }, 0);
    }
  }

  async function upload(file: File) {
    if (!canManage || uploading) return;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!extensions.has(extension)) { setError("Use a .md, .txt, .pdf, or .docx file."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("File exceeds the 5 MB limit."); return; }
    setUploading(true); setError(null); setSuccess(null);
    const body = new FormData();
    body.append("file", file); body.append("category", category);
    try {
      const response = await fetch("/api/knowledge/upload", { method: "POST", body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed.");
      setSuccess("“" + data.title + "” is a draft. Review its extracted text, then send it for approval.");
      await loadDocuments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Upload failed.");
    } finally { setUploading(false); }
  }
  function handleFiles(files: FileList | null) {
    if (files?.length) void upload(files[0]);
  }

  async function act(action: Action, document: Document) {
    if (!canManage || busy) return;
    if (action === "reject" && !rejectReason.trim()) { setDetailError("Add a reason for the submitter."); return; }
    if (action === "publish" && (!checked || !expiry)) { setDetailError("Review the extracted text and choose expiry."); return; }
    setBusy(action); setError(null); setDetailError(null); setSuccess(null);
    const body: { action: Action; note?: string; expiresAt?: string } = { action };
    if (action === "publish") body.expiresAt = new Date(expiry + "T23:59:59.000Z").toISOString();
    if (action === "reject") body.note = rejectReason.trim();
    if (action === "withdraw" && withdrawReason.trim()) body.note = withdrawReason.trim();
    try {
      const response = await fetch("/api/knowledge/documents/" + encodeURIComponent(document.id) + "/review", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update review status.");
      const messages: Record<Action, string> = {
        submit: "Sent for independent review.",
        publish: "Published. This source can now inform chatbot replies.",
        reject: "Returned to the submitter with your reason.",
        withdraw: "Withdrawn. This source can no longer inform replies.",
      };
      setSuccess(messages[action]); setConfirm(null); setChecked(false); setRejectReason(""); setWithdrawReason("");
      await loadDocuments(); await loadDetail(document.id);
    } catch (cause) {
      setDetailError(cause instanceof Error ? cause.message : "Could not update review status.");
    } finally { setBusy(null); }
  }

  async function deleteDraft(document: Document) {
    if (!canManage || busy) return;
    setBusy("delete"); setError(null); setSuccess(null);
    try {
      const response = await fetch("/api/knowledge/documents", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: document.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete draft.");
      setSuccess("“" + document.title + "” deleted."); setConfirm(null);
      if (selectedRef.current === document.id) { selectedRef.current = null; setSelectedId(null); setDetail(null); }
      await loadDocuments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete draft.");
    } finally { setBusy(null); }
  }

  const ordered = [...documents].sort((a, b) => rank(a) - rank(b) || b.created_at.localeCompare(a.created_at));
  const categoryOptions = [...new Set(documents.map((document) => document.category))].sort();
  const visible = ordered.filter((document) =>
    (document.title + " " + document.file_name + " " + document.category).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
    && matches(document, filter) && (categoryFilter === "all" || document.category === categoryFilter));
  const counts = {
    live: documents.filter((document) => document.is_live).length,
    review: documents.filter((document) => matches(document, "review")).length,
    draft: documents.filter((document) => matches(document, "draft")).length,
    expired: documents.filter((document) => matches(document, "expired")).length,
  };
  const selected = documents.find((document) => document.id === selectedId) ?? null;
  const current = detail?.document.id === selectedId ? detail.document : selected;
  const canReview = !!current && current.status === "ready" && current.review_status === "in_review" && !!current.submitted_by && current.submitted_by !== userId && current.uploaded_by !== userId;
  const canSubmit = !!current && current.status === "ready" && (["draft", "rejected", "withdrawn"].includes(current.review_status) || matches(current, "expired"));
  const canWithdraw = current?.is_live === true;
  const canDelete = (document: Document) => document.review_status === "draft" && !document.submitted_at;

  return (
    <div>
      <section className={styles.summary} aria-label="Publishing status">
        {([
          ["Live sources", counts.live, "Available to chatbot answers", styles.liveCard],
          ["Awaiting review", counts.review, "Needs another admin", styles.reviewCard],
          ["Drafts", counts.draft, "Unpublished source files", ""],
          ["Expired", counts.expired, "No longer in retrieval", ""],
        ] as const).map(([label, count, caption, accent]) =>
          <div className={[styles.summaryCard, accent].join(" ")} key={label}>
            <span>{label}</span><strong>{loading && documents.length === 0 ? "—" : count}</strong><small>{caption}</small>
          </div>)}
      </section>
      <div className={[styles.layout, !canManage && styles.readOnlyLayout].filter(Boolean).join(" ")}>
        <section className={styles.panel} aria-labelledby="library-heading" id="upload">
          <div className={styles.panelHeader}>
            <div>
              <h2 id="library-heading">Source library</h2>
              <p>{canManage ? "New uploads stay private until a second owner or admin publishes them." : "View the publication state of this workspace’s documents."}</p>
            </div>
            <span className={styles.scopeBadge}>Workspace library</span>
          </div>
          {canManage && <div className={styles.uploadBlock}>
            <div className={[styles.dropzone, dragOver && styles.dropzoneActive].filter(Boolean).join(" ")}
              onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => { event.preventDefault(); setDragOver(false); handleFiles(event.dataTransfer.files); }}>
              <div>
                <strong>{uploading ? "Processing upload…" : "Add a source document"}</strong>
                <p>Drop a file or choose one · .md, .txt, .pdf, .docx · 5 MB max</p>
              </div>
              <button type="button" className="button buttonSecondary" disabled={uploading} onClick={() => fileInput.current?.click()}>
                {uploading ? "Working…" : "Choose file"}
              </button>
              <input aria-label="Choose a knowledge document" ref={fileInput} type="file" accept=".md,.txt,.pdf,.docx" hidden
                onChange={(event) => { handleFiles(event.target.files); event.target.value = ""; }} />
            </div>
            <div className={styles.uploadControls}>
              <div className={styles.field}>
                <label htmlFor="knowledge-category">Category</label>
                <select id="knowledge-category" value={category} onChange={(event) => setCategory(event.target.value)}>
                  {categories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </div>
              <span className={styles.draftHint}>Upload → review → publish</span>
            </div>
          </div>}

          {error && <div className={[styles.feedback, styles.feedbackError].join(" ")} role="alert">{error}</div>}
          {success && <div className={[styles.feedback, styles.feedbackSuccess].join(" ")} role="status">{success}</div>}
          <div className={styles.libraryHeader} id="library">
            <h3>Documents</h3><span>{loading ? "Loading…" : visible.length + " of " + documents.length}</span>
          </div>
          <div className={styles.filters}>
            <div className={[styles.field, styles.search].join(" ")}>
              <label htmlFor="knowledge-search">Search</label>
              <input id="knowledge-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Title, file, or category" />
            </div>
            <div className={styles.field}>
              <label htmlFor="knowledge-filter">Publication</label>
              <select id="knowledge-filter" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
                <option value="all">All states</option><option value="review">Awaiting review</option>
                <option value="live">Live</option><option value="draft">Draft / withdrawn</option>
                <option value="expired">Expired</option><option value="attention">Needs attention</option>
              </select>
            </div>
            <div className={styles.field}>
              <label htmlFor="knowledge-filter-category">Category</label>
              <select id="knowledge-filter-category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="all">All categories</option>
                {categoryOptions.map((item) => <option key={item} value={item}>{categoryLabel(item)}</option>)}
              </select>
            </div>
          </div>

          {loading && documents.length === 0
            ? <div className={styles.emptyState} role="status">Loading documents…</div>
            : documents.length === 0
              ? <div className={styles.emptyState}>
                  <strong>{error ? "Library unavailable" : "No source documents yet"}</strong>
                  {error ? "Check the connection and retry." : canManage ? "Upload a file to start the approval flow." : "An owner or admin can add a source file."}
                  <div><button type="button" className="button buttonSecondary" onClick={() => void loadDocuments()}>Refresh library</button></div>
                </div>
              : visible.length === 0
                ? <div className={styles.emptyState}><strong>No matching documents</strong>Adjust the search or filters.</div>
                : <ul className={styles.documentList} aria-label="Knowledge documents">
                  {visible.map((document) => {
                    const [label, color] = statusFor(document);
                    return <li key={document.id} className={[styles.document, selectedId === document.id && styles.selectedDocument].filter(Boolean).join(" ")}>
                      <div className={styles.documentMain}>
                        <div className={styles.documentTitle}>
                          <strong>{document.title}</strong><span className={[styles.status, color].join(" ")}>{label}</span>
                        </div>
                        <div className={styles.documentMeta}>
                          <span>{document.file_name}</span><span>{categoryLabel(document.category)}</span>
                          <span>{document.chunk_count} chunks</span><span>{dateLabel(document.created_at)}</span>
                        </div>
                      </div>
                      {canManage && <div className={styles.rowActions}>
                        <button type="button" className={styles.inspectButton} aria-pressed={selectedId === document.id} onClick={() => select(document.id)}>Review</button>
                        {canDelete(document) && <button type="button" className={styles.deleteButton} disabled={!!busy}
                          onClick={() => { select(document.id); setConfirm("delete"); }}
                          aria-label={"Delete draft " + document.title}>Delete</button>}
                      </div>}
                    </li>;
                  })}
                </ul>}
        </section>

        {canManage && <aside ref={reviewPanel} tabIndex={-1} style={{ scrollMarginTop: "1rem" }} className={[styles.panel, styles.reviewPanel].join(" ")} aria-label="Document review">
          {!selectedId ? <div className={styles.selectPrompt}>
            <span className={styles.promptIcon}>◎</span><h2>Select a document</h2>
            <p>Inspect extracted text and publication history before you take action.</p>
          </div> : <>
            <div className={styles.reviewHeader}>
              <div><span className={styles.panelEyebrow}>DOCUMENT REVIEW</span><h2>{current?.title ?? "Loading document"}</h2><p>{current?.file_name ?? ""}</p></div>
              {current && <span className={[styles.status, statusFor(current)[1]].join(" ")}>{statusFor(current)[0]}</span>}
            </div>
            {detailError && <div className={[styles.feedback, styles.feedbackError].join(" ")} role="alert">
              {detailError} <button type="button" className={styles.inlineRetry} onClick={() => void loadDetail(selectedId)}>Retry</button>
            </div>}
            {detailLoading && <div className={styles.previewLoading} role="status">Loading extracted text and history…</div>}
            {detail && detail.document.id === selectedId && <>
              <dl className={styles.reviewFacts}>
                <div><dt>Submitted</dt><dd title={detail.document.submitted_by ?? undefined}>{detail.document.submitted_at ? dateLabel(detail.document.submitted_at) + " · " + actorLabel(detail.document.submitted_by, detail.events) : "Not submitted"}</dd></div>
                <div><dt>Reviewed</dt><dd title={detail.document.reviewed_by ?? undefined}>{detail.document.reviewed_at ? dateLabel(detail.document.reviewed_at) + " · " + actorLabel(detail.document.reviewed_by, detail.events) : "Pending"}</dd></div>
                <div><dt>Expires</dt><dd>{dateLabel(detail.document.expires_at)}</dd></div>
              </dl>
              {detail.document.review_note && <div className={styles.reviewNote}><strong>Review note</strong><p>{detail.document.review_note}</p></div>}
              <div className={styles.previewHeading}><h3>Extracted text</h3><span>{(detail.document.content?.length ?? 0).toLocaleString()} characters</span></div>
              <pre className={styles.previewText} tabIndex={0}>{detail.document.content || "No text was extracted from this file."}</pre>

              {canSubmit && <div className={styles.actionArea}>
                <p>Only a different owner or admin can approve this source for live answers.</p>
                <button type="button" className="button buttonPrimary" disabled={!!busy} onClick={() => void act("submit", detail.document)}>
                  {busy === "submit" ? "Submitting…" : matches(detail.document, "expired") ? "Renew for review" : "Send for review"}
                </button>
              </div>}
              {detail.document.review_status === "in_review" && !canReview && <div className={styles.actionArea}>
                <p>A different owner or admin must review and publish this source.</p>
                <Link href="/settings/team" className={styles.teamLink}>Manage reviewers →</Link>
              </div>}
              {canReview && <div className={styles.actionArea}>
                <h3>Publish to chatbot</h3>
                <p>Publishing makes this document available to the live widget and Test Lab until expiry.</p>
                <div className={styles.field}>
                  <label htmlFor="knowledge-expiry">Expiry date</label>
                  <input id="knowledge-expiry" type="date" min={bounds.min} max={bounds.max} value={expiry} onChange={(event) => setExpiry(event.target.value)} />
                  <small className={styles.help}>Expires at 23:59 UTC on the selected date.</small>
                </div>
                <label className={styles.confirmCheck}>
                  <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
                  <span>I checked the extracted text, claims, and expiry.</span>
                </label>
                <button type="button" className="button buttonPrimary" disabled={!!busy || !checked || !expiry} onClick={() => void act("publish", detail.document)}>
                  {busy === "publish" ? "Publishing…" : "Publish to chatbot"}
                </button>
                <div className={styles.secondaryAction}>
                  {confirm === "reject" ? <div className={styles.confirmBox}>
                    <label htmlFor="knowledge-reject">Reason for return</label>
                    <textarea id="knowledge-reject" rows={3} maxLength={500} value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder="What should be corrected?" />
                    <div><button type="button" className="button buttonSecondary" disabled={!!busy || !rejectReason.trim()} onClick={() => void act("reject", detail.document)}>
                      {busy === "reject" ? "Returning…" : "Return for changes"}
                    </button><button type="button" className={styles.textButton} onClick={() => setConfirm(null)}>Cancel</button></div>
                  </div> : <button type="button" className={styles.textButton} onClick={() => setConfirm("reject")}>Return for changes</button>}
                </div>
              </div>}
              {canWithdraw && <div className={styles.actionArea}>
                <h3>Live document</h3><p>Withdrawing removes this source from future chatbot retrieval immediately.</p>
                {confirm === "withdraw" ? <div className={styles.confirmBox}>
                  <label htmlFor="knowledge-withdraw">Reason (optional)</label>
                  <textarea id="knowledge-withdraw" rows={2} maxLength={500} value={withdrawReason} onChange={(event) => setWithdrawReason(event.target.value)} />
                  <div><button type="button" className="button buttonSecondary" disabled={!!busy} onClick={() => void act("withdraw", detail.document)}>
                    {busy === "withdraw" ? "Withdrawing…" : "Confirm withdrawal"}
                  </button><button type="button" className={styles.textButton} onClick={() => setConfirm(null)}>Cancel</button></div>
                </div> : <button type="button" className={styles.withdrawButton} onClick={() => setConfirm("withdraw")}>Withdraw from chatbot</button>}
              </div>}
              {confirm === "delete" && canDelete(detail.document) && <div className={styles.confirmBox} role="group" aria-label="Confirm draft deletion">
                <strong>Delete this unreviewed draft?</strong><p>This cannot be undone.</p>
                <div><button type="button" className={styles.withdrawButton} disabled={!!busy} onClick={() => void deleteDraft(detail.document)}>{busy === "delete" ? "Deleting…" : "Delete draft"}</button>
                  <button type="button" className={styles.textButton} onClick={() => setConfirm(null)}>Cancel</button></div>
              </div>}
              <div className={styles.eventSection}>
                <h3>Review history</h3>
                {detail.events.length === 0 ? <p>No review activity yet.</p> : <ol className={styles.eventList}>
                  {detail.events.map((event) => <li key={event.id}>
                    <span className={styles.eventDot} />
                    <div><strong>{eventNames[event.action] ?? event.action}</strong>
                      <small title={event.actor_user_id}>{dateLabel(event.created_at, true)} · {actorLabel(event.actor_user_id, detail.events)}</small>
                      {event.note && <p>{event.note}</p>}
                    </div>
                  </li>)}
                </ol>}
              </div>
            </>}
          </>}
        </aside>}
      </div>
    </div>
  );
}
