"use client";

import { useCallback, useEffect, useState } from "react";

const PRESET_COLORS = [
  "#111827", "#1f2937", "#2563eb", "#7c3aed",
  "#059669", "#d97706", "#ec4899", "#06b6d4",
  "#ef4444", "#0f172a",
];

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 14px",
  borderRadius: "8px",
  border: "1px solid var(--border, #d1d5db)",
  fontSize: "14px",
  fontFamily: "inherit",
  color: "var(--text, #111827)",
  background: "var(--surface, #fff)",
  outline: "none",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "13px",
  fontWeight: 600,
  color: "var(--text, #111827)",
  marginBottom: "6px",
};

const hintStyle: React.CSSProperties = {
  fontSize: "12px",
  color: "var(--text-muted, #6b7280)",
  marginTop: "4px",
};

export function WidgetCustomize() {
  const [botName, setBotName] = useState("");
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#111827");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/widget/settings");
      if (!res.ok) return;
      const data = await res.json();
      setBotName(data.botName || "");
      setWelcomeMessage(data.welcomeMessage || "");
      setPrimaryColor(data.primaryColor || "#111827");
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void fetchSettings();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchSettings]);

  async function handleSave() {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const res = await fetch("/api/widget/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ botName, welcomeMessage, primaryColor }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save.");
        return;
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {
      setError("Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div style={{ padding: "24px", color: "var(--text-muted, #6b7280)" }}>Loading settings...</div>;
  }

  return (
    <div style={{
      background: "var(--surface, #f9fafb)",
      border: "1px solid var(--border, #e5e7eb)",
      borderRadius: "12px",
      padding: "24px",
      marginBottom: "24px",
    }}>
      <h3 style={{ fontSize: "14px", fontWeight: 600, marginBottom: "4px", color: "var(--text, #111827)" }}>
        Customize Widget
      </h3>
      <p style={{ fontSize: "13px", color: "var(--text-muted, #6b7280)", marginBottom: "24px" }}>
        Change how the chat widget looks and behaves on your website.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Bot Name */}
        <div>
          <label style={labelStyle}>Bot Name</label>
          <input
            type="text"
            value={botName}
            onChange={(e) => setBotName(e.target.value)}
            placeholder="Aureum Assistant"
            maxLength={100}
            style={inputStyle}
          />
          <p style={hintStyle}>The name shown in the chat header.</p>
        </div>

        {/* Welcome Message */}
        <div>
          <label style={labelStyle}>Welcome Message</label>
          <textarea
            value={welcomeMessage}
            onChange={(e) => setWelcomeMessage(e.target.value)}
            placeholder="Hi! How can I help you today?"
            maxLength={500}
            rows={3}
            style={{ ...inputStyle, resize: "vertical", minHeight: "72px" }}
          />
          <p style={hintStyle}>First message shown when a visitor opens the chat.</p>
        </div>

        {/* Primary Color */}
        <div>
          <label style={labelStyle}>Theme Color</label>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "8px" }}>
            <input
              type="color"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              style={{
                width: "40px", height: "40px", border: "2px solid var(--border, #d1d5db)",
                borderRadius: "8px", cursor: "pointer", padding: "2px",
              }}
            />
            <input
              type="text"
              value={primaryColor}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{0,6}$/.test(v)) setPrimaryColor(v);
              }}
              maxLength={7}
              style={{ ...inputStyle, width: "120px", fontFamily: "monospace" }}
            />
          </div>
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {PRESET_COLORS.map((color) => (
              <button
                key={color}
                onClick={() => setPrimaryColor(color)}
                style={{
                  width: "28px", height: "28px", borderRadius: "6px",
                  background: color, border: primaryColor === color ? "2px solid var(--text, #111)" : "2px solid transparent",
                  cursor: "pointer", transition: "border 0.1s",
                }}
                title={color}
              />
            ))}
          </div>
          <p style={hintStyle}>Used for the chat bubble, header, and send button.</p>
        </div>

        {/* Preview strip */}
        <div>
          <label style={labelStyle}>Preview</label>
          <div style={{
            display: "flex", alignItems: "center", gap: "12px",
            padding: "16px", background: primaryColor, borderRadius: "10px", color: "#fff",
          }}>
            <div style={{
              width: "36px", height: "36px", borderRadius: "50%",
              background: "rgba(255,255,255,0.2)", display: "flex",
              alignItems: "center", justifyContent: "center",
              fontWeight: 600, fontSize: "15px", flexShrink: 0,
            }}>
              {(botName || "A").charAt(0).toUpperCase()}
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: "15px" }}>{botName || "Aureum Assistant"}</div>
              <div style={{ fontSize: "12px", opacity: 0.85 }}>Online</div>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback + Save */}
      {error && (
        <div style={{
          background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "8px",
          padding: "10px 14px", marginTop: "16px", color: "#dc2626", fontSize: "13px",
        }}>
          {error}
        </div>
      )}

      <div style={{ marginTop: "20px", display: "flex", alignItems: "center", gap: "12px" }}>
        <button
          onClick={handleSave}
          disabled={saving}
          style={{
            padding: "10px 24px", borderRadius: "8px",
            background: saving ? "#9ca3af" : "var(--accent, #111827)",
            color: "#fff", border: "none", cursor: saving ? "default" : "pointer",
            fontWeight: 500, fontSize: "14px", transition: "background 0.15s",
          }}
        >
          {saving ? "Saving..." : "Save Changes"}
        </button>
        {saved && (
          <span style={{ fontSize: "13px", color: "#059669", fontWeight: 500 }}>
            Settings saved!
          </span>
        )}
      </div>
    </div>
  );
}
