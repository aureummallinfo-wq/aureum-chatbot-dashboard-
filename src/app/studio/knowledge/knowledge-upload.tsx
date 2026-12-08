"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./knowledge.module.css";

type Document = {
  id: string;
  title: string;
  category: string;
  file_name: string;
  file_type: string;
  chunk_count: number;
  status: "processing" | "ready" | "error";
  created_at: string;
};

type KnowledgeUploadProps = {
  initialDocuments?: Document[];
};

const CATEGORIES = [
  { value: "general", label: "General" },
  { value: "real-estate", label: "Real Estate & Properties" },
  { value: "services", label: "Services & Amenities" },
  { value: "company", label: "Company & Brand" },
  { value: "policies", label: "Policies & Legal" },
  { value: "faq", label: "FAQs & Common Questions" },
  { value: "promotions", label: "Promotions & Offers" },
];

const allowedExtensions = new Set(["md", "txt", "pdf", "docx"]);
const maxFileSize = 5 * 1024 * 1024;

function categoryLabel(category: string) {
  return CATEGORIES.find((item) => item.value === category)?.label ?? category;
}

function statusLabel(status: Document["status"]) {
  if (status === "ready") return "Ready";
  if (status === "processing") return "Processing";
  return "Failed";
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}

export function KnowledgeUpload({ initialDocuments }: KnowledgeUploadProps) {
  const router = useRouter();
  const [documents, setDocuments] = useState<Document[]>(() => initialDocuments ?? []);
  const [loading, setLoading] = useState(initialDocuments === undefined);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("general");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/knowledge/documents", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.documents)) {
        throw new Error(data.error || "Could not load documents.");
      }
      setDocuments(data.documents);
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Could not load documents. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialDocuments !== undefined) return;
    const timeout = window.setTimeout(() => { void fetchDocuments(); }, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchDocuments, initialDocuments]);

  async function uploadFile(file: File) {
    if (uploading) return;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!allowedExtensions.has(extension)) {
      setError("Use a .md, .txt, .pdf, or .docx file.");
      setSuccess(null);
      return;
    }
    if (file.size > maxFileSize) {
      setError("File exceeds the 5 MB limit.");
      setSuccess(null);
      return;
    }
    setUploading(true);
    setError(null);
    setSuccess(null);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", selectedCategory);
    try {
      const response = await fetch("/api/knowledge/upload", { method: "POST", body: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Upload failed.");
      setSuccess(`"${data.title}" uploaded. ${data.chunkCount} text chunks stored.`);
      await fetchDocuments();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    void uploadFile(files[0]);
  }

  async function handleDelete(document: Document) {
    if (!window.confirm(`Delete "${document.title}"? This cannot be undone.`)) return;
    setDeletingId(document.id);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch("/api/knowledge/documents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: document.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not delete document.");
      setDocuments((current) => current.filter((item) => item.id !== document.id));
      setSuccess(`"${document.title}" deleted.`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete document. Try again.");
    } finally {
      setDeletingId(null);
    }
  }

  const categoriesInUse = Array.from(new Set(documents.map((document) => document.category))).sort();
  const visibleDocuments = documents.filter((document) => {
    const matchesSearch = `${document.title} ${document.file_name} ${document.category}`
      .toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
    return matchesSearch
      && (statusFilter === "all" || document.status === statusFilter)
      && (categoryFilter === "all" || document.category === categoryFilter);
  });

  return (
    <div>
      <div
        className={`${styles.dropzone}${dragOver ? ` ${styles.dropzoneActive}` : ""}`}
        onDragOver={(event) => { event.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          handleFiles(event.dataTransfer.files);
        }}
      >
        <div>
          <strong>{uploading ? "Uploading and processing." : "Drop a file here"}</strong>
          <p>One file at a time � Markdown, text, PDF, or Word � up to 5 MB</p>
        </div>
        <button type="button" className="button buttonSecondary" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
          {uploading ? "Working." : "Choose file"}
        </button>
        <input
          aria-label="Choose a knowledge document"
          ref={fileInputRef}
          type="file"
          accept=".md,.txt,.pdf,.docx"
          hidden
          onChange={(event) => {
            handleFiles(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      <div className={styles.uploadControls}>
        <div className={styles.field}>
          <label htmlFor="knowledge-category">Upload category</label>
          <select id="knowledge-category" value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
            {CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
          </select>
        </div>
        <p className={styles.help}>The file is added to this workspace. Review its status before relying on it in answers.</p>
      </div>

      {error && <div className={`${styles.feedback} ${styles.feedbackError}`} role="alert">{error}</div>}
      {loadError && documents.length > 0 && <div className={`${styles.feedback} ${styles.feedbackError}`} role="alert">{loadError}</div>}
      {success && <div className={`${styles.feedback} ${styles.feedbackSuccess}`} role="status">{success}</div>}

      <div className={styles.libraryHeader} id="library">
        <h3>Document library</h3>
        <span>{loading ? "Loading." : `${visibleDocuments.length} of ${documents.length}`}</span>
      </div>
      <div className={styles.filters}>
        <div className={`${styles.field} ${styles.search}`}>
          <label htmlFor="knowledge-search">Search documents</label>
          <input id="knowledge-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Title, file, or category" />
        </div>
        <div className={styles.field}>
          <label htmlFor="knowledge-status">Status</label>
          <select id="knowledge-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="ready">Ready</option>
            <option value="processing">Processing</option>
            <option value="error">Failed</option>
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor="knowledge-filter-category">Category</label>
          <select id="knowledge-filter-category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
            <option value="all">All categories</option>
            {categoriesInUse.map((category) => <option key={category} value={category}>{categoryLabel(category)}</option>)}
          </select>
        </div>
      </div>

      {loading ? (
        <div className={styles.emptyState} role="status">Loading documents.</div>
      ) : documents.length === 0 ? (
        <div className={styles.emptyState}>
          <strong>{loadError ? "Could not load documents" : "No documents yet"}</strong>
          {loadError ? "Check the connection and try again." : "Upload a source file to make its facts available to the chatbot."}
          {loadError && <div><button type="button" className={`button buttonSecondary ${styles.retry}`} onClick={() => void fetchDocuments()}>Retry loading</button></div>}
        </div>
      ) : visibleDocuments.length === 0 ? (
        <div className={styles.emptyState}><strong>No matching documents</strong>Adjust the search or filters to see more results.</div>
      ) : (
        <ul className={styles.documentList} aria-label="Knowledge documents">
          {visibleDocuments.map((document) => (
            <li className={styles.document} key={document.id}>
              <div className={styles.documentMain}>
                <div className={styles.documentTitle}>
                  <strong>{document.title}</strong>
                  <span className={`${styles.status} ${document.status === "ready" ? styles.ready : document.status === "processing" ? styles.processing : styles.failed}`}>
                    {statusLabel(document.status)}
                  </span>
                </div>
                <div className={styles.documentMeta}>
                  <span>{document.file_name}</span>
                  <span>{categoryLabel(document.category)}</span>
                  <span>{document.chunk_count} chunks</span>
                  <span>{dateLabel(document.created_at)}</span>
                </div>
              </div>
              <button type="button" className={styles.deleteButton} disabled={deletingId === document.id} onClick={() => void handleDelete(document)} aria-label={`Delete ${document.title}`}>
                {deletingId === document.id ? "Deleting." : "Delete"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

