"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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

const CATEGORIES = [
  { value: "general", label: "General" },
  { value: "real-estate", label: "Real Estate & Properties" },
  { value: "services", label: "Services & Amenities" },
  { value: "company", label: "Company & Brand" },
  { value: "policies", label: "Policies & Legal" },
  { value: "faq", label: "FAQs & Common Questions" },
  { value: "promotions", label: "Promotions & Offers" },
];

export function KnowledgeUpload() {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("general");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch("/api/knowledge/documents");
      const data = await res.json();
      if (data.documents) setDocuments(data.documents);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void fetchDocuments();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchDocuments]);

  async function uploadFile(file: File) {
    setUploading(true);
    setError(null);
    setSuccess(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("category", selectedCategory);

    try {
      const res = await fetch("/api/knowledge/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Upload failed.");
        return;
      }

      setSuccess(`"${data.title}" uploaded successfully (${data.chunkCount} chunks).`);
      fetchDocuments();
    } catch {
      setError("Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    uploadFile(files[0]);
  }

  async function handleDelete(docId: string, title: string) {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    try {
      const res = await fetch("/api/knowledge/documents", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: docId }),
      });
      if (res.ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== docId));
        setSuccess(`"${title}" deleted.`);
      }
    } catch {
      setError("Failed to delete document.");
    }
  }

  const statusColors: Record<string, { bg: string; text: string; label: string }> = {
    ready: { bg: "#dcfce7", text: "#166534", label: "Ready" },
    processing: { bg: "#fef3c7", text: "#92400e", label: "Processing" },
    error: { bg: "#fee2e2", text: "#991b1b", label: "Error" },
  };

  return (
    <div>
      {/* Upload area */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
        onClick={() => fileInputRef.current?.click()}
        style={{
          border: `2px dashed ${dragOver ? "var(--ink, #111827)" : "var(--line, #d1d5db)"}`,
          borderRadius: "12px",
          padding: "40px 24px",
          textAlign: "center",
          cursor: "pointer",
          background: dragOver ? "rgba(17,24,39,0.03)" : "var(--surface, #f9fafb)",
          transition: "all 0.15s",
          marginBottom: "16px",
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.txt,.pdf,.docx"
          onChange={(e) => handleFiles(e.target.files)}
          style={{ display: "none" }}
        />
        <div style={{ marginBottom: "8px" }}>
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted, #9ca3af)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ margin: "0 auto" }}>
            <path d="M12 3v12M7 8l5-5 5 5" />
            <path d="M20 21H4a2 2 0 0 1-2-2v-4h20v4a2 2 0 0 1-2 2Z" />
          </svg>
        </div>
        {uploading ? (
          <p style={{ color: "var(--ink, #111827)", fontWeight: 500, margin: 0 }}>Uploading...</p>
        ) : (
          <>
            <p style={{ fontWeight: 500, color: "var(--text, #111827)", margin: "0 0 4px" }}>
              Drop a file here or click to upload
            </p>
            <p style={{ fontSize: "13px", color: "var(--text-muted, #6b7280)", margin: 0 }}>
              Supports .md, .txt, .pdf, .docx (max 5MB)
            </p>
          </>
        )}
      </div>

      {/* Category selector */}
      <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "24px" }}>
        <label style={{ fontSize: "13px", fontWeight: 500, color: "var(--text, #111827)" }}>Category:</label>
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          style={{
            padding: "6px 12px",
            borderRadius: "8px",
            border: "1px solid var(--border, #d1d5db)",
            fontSize: "13px",
            background: "var(--surface, #fff)",
            color: "var(--text, #111827)",
          }}
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </div>

      {/* Feedback messages */}
      {error && (
        <div style={{
          background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px",
          padding: "12px 16px", marginBottom: "16px", color: "#dc2626", fontSize: "13px",
        }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{
          background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px",
          padding: "12px 16px", marginBottom: "16px", color: "#166534", fontSize: "13px",
        }}>
          {success}
        </div>
      )}

      {/* Documents list */}
      {loading ? (
        <p style={{ color: "var(--text-muted, #6b7280)", fontSize: "13px" }}>Loading documents...</p>
      ) : documents.length === 0 ? (
        <div style={{
          textAlign: "center", padding: "40px", color: "var(--text-muted, #6b7280)",
          background: "var(--surface, #f9fafb)", borderRadius: "12px",
          border: "1px solid var(--border, #e5e7eb)",
        }}>
          <p style={{ fontWeight: 500, marginBottom: "4px" }}>No documents yet</p>
          <p style={{ fontSize: "13px", margin: 0 }}>Upload your first document to start training the chatbot.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {documents.map((doc) => {
            const st = statusColors[doc.status] || statusColors.error;
            return (
              <div
                key={doc.id}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "14px 16px", background: "var(--surface, #fff)",
                  border: "1px solid var(--border, #e5e7eb)", borderRadius: "10px",
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                    <strong style={{ fontSize: "14px", color: "var(--text, #111827)" }}>{doc.title}</strong>
                    <span style={{
                      fontSize: "11px", padding: "2px 8px", borderRadius: "10px",
                      background: st.bg, color: st.text, fontWeight: 500,
                    }}>
                      {st.label}
                    </span>
                  </div>
                  <div style={{ fontSize: "12px", color: "var(--text-muted, #6b7280)", display: "flex", gap: "12px" }}>
                    <span>{doc.file_name}</span>
                    <span>{doc.chunk_count} chunks</span>
                    <span>{doc.category}</span>
                    <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
                <button
                  onClick={() => handleDelete(doc.id, doc.title)}
                  style={{
                    background: "none", border: "none", cursor: "pointer", padding: "6px",
                    color: "var(--text-muted, #9ca3af)", borderRadius: "6px",
                  }}
                  title="Delete document"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
