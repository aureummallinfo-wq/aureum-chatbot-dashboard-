"use client";

import { useEffect, useState } from "react";

export function WidgetEmbed() {
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/widget/embed-key")
      .then((r) => r.json())
      .then((data) => {
        if (data.publicKey) {
          setPublicKey(data.publicKey);
        } else {
          setError("No workspace found. Please create a workspace first.");
        }
      })
      .catch(() => setError("Failed to load widget key."))
      .finally(() => setLoading(false));
  }, []);

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const snippet = publicKey
    ? `<script src="${baseUrl}/widget.js?key=${publicKey}"></script>`
    : "";

  function copySnippet() {
    if (!snippet) return;
    navigator.clipboard.writeText(snippet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (loading) {
    return (
      <div style={{ padding: "24px", color: "var(--muted)" }}>
        Loading widget configuration...
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: "24px" }}>
        <div style={{
          background: "var(--surface-raised, #fef2f2)",
          border: "1px solid var(--border-error, #fecaca)",
          borderRadius: "8px",
          padding: "16px",
          color: "var(--text-error, #dc2626)",
        }}>
          {error}
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: "0 0 32px" }}>
      <div style={{
        background: "var(--surface, #f9fafb)",
        border: "1px solid var(--border, #e5e7eb)",
        borderRadius: "12px",
        padding: "24px",
        marginBottom: "24px",
      }}>
        <h3 style={{ fontSize: "14px", fontWeight: 600, marginBottom: "8px", color: "var(--text, #111827)" }}>
          Embed Code
        </h3>
        <p style={{ fontSize: "13px", color: "var(--text-muted, #6b7280)", marginBottom: "16px" }}>
          Paste this snippet before the closing <code>&lt;/body&gt;</code> tag of your website.
        </p>
        <div style={{
          background: "var(--surface-inset, #1f2937)",
          borderRadius: "8px",
          padding: "16px",
          fontFamily: "'SF Mono', 'Fira Code', monospace",
          fontSize: "13px",
          color: "#e5e7eb",
          wordBreak: "break-all",
          lineHeight: 1.6,
          position: "relative",
        }}>
          {snippet}
          <button
            onClick={copySnippet}
            style={{
              position: "absolute",
              top: "8px",
              right: "8px",
              background: copied ? "#059669" : "#374151",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              padding: "6px 12px",
              fontSize: "12px",
              cursor: "pointer",
              fontWeight: 500,
              transition: "background 0.15s",
            }}
          >
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
      </div>

      <div style={{
        background: "var(--surface, #f9fafb)",
        border: "1px solid var(--border, #e5e7eb)",
        borderRadius: "12px",
        padding: "24px",
      }}>
        <h3 style={{ fontSize: "14px", fontWeight: 600, marginBottom: "8px", color: "var(--text, #111827)" }}>
          Live Preview
        </h3>
        <p style={{ fontSize: "13px", color: "var(--text-muted, #6b7280)", marginBottom: "16px" }}>
          This is how the chat widget will appear on your website.
        </p>
        <div style={{
          border: "1px solid var(--border, #e5e7eb)",
          borderRadius: "8px",
          height: "500px",
          position: "relative",
          overflow: "hidden",
          background: "#ffffff",
        }}>
          <iframe
            srcDoc={`<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:40px;font-family:sans-serif;color:#666;background:#fafafa">
  <h1 style="color:#111;font-size:20px">Your Website</h1>
  <p>The Aureum chat widget will appear in the bottom-right corner.</p>
  <script src="${baseUrl}/widget.js?key=${publicKey}"></script>
</body>
</html>`}
            style={{
              width: "100%",
              height: "100%",
              border: "none",
            }}
            title="Widget Preview"
            sandbox="allow-scripts allow-same-origin"
          />
        </div>
      </div>
    </div>
  );
}
