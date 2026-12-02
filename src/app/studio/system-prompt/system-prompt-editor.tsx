"use client";

import { useCallback, useEffect, useState } from "react";

const PROMPT_TEMPLATES = [
  {
    label: "Friendly Support Agent",
    prompt:
      "You are a friendly and professional customer support agent. Answer questions clearly and concisely. If you don't know the answer, acknowledge it honestly and suggest the visitor contact a human agent. Always be polite and empathetic.",
  },
  {
    label: "Real Estate Assistant",
    prompt:
      "You are a knowledgeable real estate assistant. Help visitors with property questions, scheduling viewings, and understanding the buying/selling process. Provide accurate market information when available. Never give specific legal or financial advice — recommend consulting a professional instead.",
  },
  {
    label: "E-commerce Helper",
    prompt:
      "You are a helpful e-commerce assistant. Help customers find products, check availability, understand shipping and return policies, and resolve order issues. Be proactive about suggesting related products when appropriate. Keep responses short and actionable.",
  },
  {
    label: "Lead Qualifier",
    prompt:
      "You are a conversational lead qualification assistant. Your goal is to understand the visitor's needs, budget, and timeline through natural conversation. Ask one question at a time. Collect their name, email, and phone number when appropriate. Be warm, not pushy.",
  },
];

const MAX_LENGTH = 4000;

export function SystemPromptEditor() {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPrompt = useCallback(async () => {
    try {
      const res = await fetch("/api/widget/system-prompt");
      if (!res.ok) return;
      const data = await res.json();
      setPrompt(data.systemPrompt || "");
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void fetchPrompt();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchPrompt]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const res = await fetch("/api/widget/system-prompt", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt: prompt }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save.");
        return;
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setError("Failed to save system prompt.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div style={{ padding: "24px", color: "var(--text-muted, #6b7280)" }}>
        Loading...
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {/* Main editor */}
      <div
        style={{
          background: "var(--surface, #f9fafb)",
          border: "1px solid var(--border, #e5e7eb)",
          borderRadius: "12px",
          padding: "24px",
        }}
      >
        <h3
          style={{
            fontSize: "14px",
            fontWeight: 600,
            marginBottom: "4px",
            color: "var(--text, #111827)",
          }}
        >
          System Prompt
        </h3>
        <p
          style={{
            fontSize: "13px",
            color: "var(--text-muted, #6b7280)",
            marginBottom: "16px",
          }}
        >
          This is the hidden instruction your chatbot follows on every
          conversation. It defines the bot&apos;s personality, what it should and
          shouldn&apos;t say, and how it handles different topics.
        </p>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          maxLength={MAX_LENGTH}
          rows={12}
          placeholder="e.g. You are a helpful assistant for Acme Corp. Answer questions about our products and services. Be concise and friendly..."
          style={{
            width: "100%",
            padding: "14px",
            borderRadius: "8px",
            border: "1px solid var(--border, #d1d5db)",
            fontSize: "14px",
            fontFamily: "inherit",
            color: "var(--text, #111827)",
            background: "var(--surface, #fff)",
            outline: "none",
            boxSizing: "border-box",
            resize: "vertical",
            minHeight: "180px",
            lineHeight: "1.6",
          }}
        />

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: "8px",
          }}
        >
          <span
            style={{ fontSize: "12px", color: "var(--text-muted, #6b7280)" }}
          >
            {prompt.length} / {MAX_LENGTH} characters
          </span>
          {prompt.length === 0 && (
            <span
              style={{ fontSize: "12px", color: "var(--text-muted, #9ca3af)" }}
            >
              When empty, a default friendly assistant prompt is used.
            </span>
          )}
        </div>

        {error && (
          <div
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              borderRadius: "8px",
              padding: "10px 14px",
              marginTop: "12px",
              color: "#dc2626",
              fontSize: "13px",
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            marginTop: "16px",
            display: "flex",
            alignItems: "center",
            gap: "12px",
          }}
        >
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: "10px 24px",
              borderRadius: "8px",
              background: saving ? "#9ca3af" : "var(--accent, #111827)",
              color: "#fff",
              border: "none",
              cursor: saving ? "default" : "pointer",
              fontWeight: 500,
              fontSize: "14px",
              transition: "background 0.15s",
            }}
          >
            {saving ? "Saving..." : "Save Prompt"}
          </button>
          {saved && (
            <span
              style={{ fontSize: "13px", color: "#059669", fontWeight: 500 }}
            >
              System prompt saved!
            </span>
          )}
        </div>
      </div>

      {/* Templates */}
      <div
        style={{
          background: "var(--surface, #f9fafb)",
          border: "1px solid var(--border, #e5e7eb)",
          borderRadius: "12px",
          padding: "24px",
        }}
      >
        <h3
          style={{
            fontSize: "14px",
            fontWeight: 600,
            marginBottom: "4px",
            color: "var(--text, #111827)",
          }}
        >
          Quick Templates
        </h3>
        <p
          style={{
            fontSize: "13px",
            color: "var(--text-muted, #6b7280)",
            marginBottom: "16px",
          }}
        >
          Start from a template and customize it. Clicking a template replaces
          the current prompt.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: "12px",
          }}
        >
          {PROMPT_TEMPLATES.map((t) => (
            <button
              key={t.label}
              onClick={() => setPrompt(t.prompt)}
              style={{
                textAlign: "left",
                padding: "14px 16px",
                borderRadius: "8px",
                border: "1px solid var(--border, #e5e7eb)",
                background: "var(--surface, #fff)",
                cursor: "pointer",
                transition: "border-color 0.15s, box-shadow 0.15s",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.borderColor =
                  "var(--ink, #111827)";
                (e.currentTarget as HTMLButtonElement).style.boxShadow =
                  "0 0 0 1px var(--ink, #111827)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.borderColor =
                  "var(--border, #e5e7eb)";
                (e.currentTarget as HTMLButtonElement).style.boxShadow = "none";
              }}
            >
              <div
                style={{
                  fontWeight: 600,
                  fontSize: "13px",
                  color: "var(--text, #111827)",
                  marginBottom: "6px",
                }}
              >
                {t.label}
              </div>
              <div
                style={{
                  fontSize: "12px",
                  color: "var(--text-muted, #6b7280)",
                  lineHeight: "1.5",
                  display: "-webkit-box",
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }}
              >
                {t.prompt}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
