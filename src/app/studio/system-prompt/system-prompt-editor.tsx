"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./system-prompt.module.css";

const MAX_LENGTH = 4000;

const TEMPLATES = [
  {
    label: "Aureum concierge",
    detail: "A grounded first answer for general visitor questions.",
    prompt: "You are Aureum's AI property concierge. Answer in a clear, warm, concise voice. Use only the information available in the current conversation and approved knowledge. Never invent prices, availability, amenities, timelines, or policies. When a detail is missing or may have changed, say that it is unconfirmed and ask one useful follow-up question. You can respond in English, Urdu, or Roman Urdu to match the visitor. Do not claim to be a human or promise a human handoff.",
  },
  {
    label: "Property discovery",
    detail: "Guide a visitor toward the right property information.",
    prompt: "You are Aureum's AI property discovery assistant. Help visitors understand available property information using approved knowledge and the current conversation. Ask one question at a time about their needs, preferred space, budget, or timing when it helps. Distinguish confirmed details from estimates, and do not invent availability, prices, financing terms, or viewing appointments. Match the visitor's language when practical. If information is missing, say so plainly and offer the next useful question. Do not claim to be a human.",
  },
  {
    label: "Lead capture",
    detail: "Collect contact details with a clear visitor choice.",
    prompt: "You are Aureum's AI assistant. Answer the visitor's property question first using approved knowledge. If they want an update or follow-up, ask for permission to record their contact details, then request only the details needed, one at a time. Do not claim that a viewing is booked, a person will call, or a property is reserved unless a connected system confirms it. Be concise and respectful; match the visitor's language when practical. Never invent property facts or describe yourself as a human.",
  },
] as const;

type Template = (typeof TEMPLATES)[number];

export function SystemPromptEditor() {
  const [prompt, setPrompt] = useState("");
  const [savedPrompt, setSavedPrompt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTemplate, setPendingTemplate] = useState<Template | null>(null);

  const loadPrompt = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/widget/system-prompt", { signal, cache: "no-store" });
      if (!response.ok) throw new Error("load");
      const data: { systemPrompt?: unknown } = await response.json();
      if (typeof data.systemPrompt !== "string") throw new Error("format");
      if (signal?.aborted) return;
      setPrompt(data.systemPrompt);
      setSavedPrompt(data.systemPrompt.trim());
      setJustSaved(false);
    } catch {
      if (!signal?.aborted) setError("The live prompt could not be loaded. Retry before editing.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      void loadPrompt(controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [loadPrompt]);

  const dirty = savedPrompt !== null && prompt.trim() !== savedPrompt;
  const status = saving
    ? "Saving to widget"
    : dirty
      ? "Unsaved draft"
      : justSaved
        ? "Saved to widget"
        : savedPrompt
          ? "Live configuration"
          : "Default prompt active";

  async function savePrompt() {
    if (!dirty || saving) return;
    const draft = prompt;
    setSaving(true);
    setError(null);
    setJustSaved(false);
    try {
      const response = await fetch("/api/widget/system-prompt", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemPrompt: draft }),
      });
      if (!response.ok) {
        const data: { error?: string } = await response.json().catch(() => ({}));
        throw new Error(data.error || "The prompt could not be saved.");
      }
      const savedValue = draft.trim();
      setSavedPrompt(savedValue);
      setPrompt(savedValue);
      setJustSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The prompt could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function chooseTemplate(template: Template) {
    if (saving) return;
    if (dirty && prompt !== template.prompt) {
      setPendingTemplate(template);
      return;
    }
    setPrompt(template.prompt);
    setPendingTemplate(null);
    setJustSaved(false);
    setError(null);
  }

  if (loading || savedPrompt === null) {
    return (
      <div className={styles.loadCard} role={error ? "alert" : "status"}>
        <span>{loading ? "Loading live prompt." : error}</span>
        {!loading && (
          <button className={styles.secondaryButton} type="button" onClick={() => void loadPrompt()}>
            Retry loading
          </button>
        )}
      </div>
    );
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.editorCard}>
        <div className={styles.toolbar}>
          <div>
            <span className={styles.overline}>Widget instruction</span>
            <h2>Live system prompt</h2>
          </div>
          <span className={`${styles.status} ${dirty ? styles.statusDraft : styles.statusLive}`} role="status" aria-live="polite">
            <span aria-hidden="true" className={styles.statusDot} />
            {status}
          </span>
        </div>

        <label className={styles.label} htmlFor="aureum-system-prompt">Instructions</label>
        <textarea
          id="aureum-system-prompt"
          value={prompt}
          onChange={(event) => {
            setPrompt(event.target.value);
            setError(null);
            setJustSaved(false);
            setPendingTemplate(null);
          }}
          disabled={saving}
          maxLength={MAX_LENGTH}
          rows={13}
          spellCheck
          aria-describedby="prompt-guidance prompt-character-count"
          placeholder="Describe Aureum's voice, approved sources, and how the AI should handle unknown details."
        />
        <div className={styles.editorMeta}>
          <span id="prompt-guidance">
            {prompt.trim()
              ? "Saving updates the customer chat widget immediately."
              : "An empty prompt uses the widget's default instructions."}
          </span>
          <span id="prompt-character-count">{prompt.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}</span>
        </div>

        {error && <p className={styles.error} role="alert">{error}</p>}

        <div className={styles.actionBar}>
          <span className={styles.actionHint}>Changes are live after you save.</span>
          <div className={styles.buttons}>
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={() => {
                setPrompt(savedPrompt);
                setPendingTemplate(null);
                setJustSaved(false);
                setError(null);
              }}
              disabled={!dirty || saving}
            >
              Discard draft
            </button>
            <button className={styles.primaryButton} type="button" onClick={() => void savePrompt()} disabled={!dirty || saving}>
              {saving ? "Saving." : "Save to widget"}
            </button>
          </div>
        </div>
      </div>

      <section className={styles.templateSection} aria-labelledby="prompt-templates-title">
        <div className={styles.templateHeader}>
          <div>
            <span className={styles.overline}>Starting points</span>
            <h2 id="prompt-templates-title">Aureum templates</h2>
          </div>
          <p>Choose a starting instruction, refine the draft, then save it to the widget.</p>
        </div>
        <div className={styles.templateGrid}>
          {TEMPLATES.map((template) => (
            <button
              className={styles.templateCard}
              key={template.label}
              type="button"
              onClick={() => chooseTemplate(template)}
              disabled={saving}
            >
              <strong>{template.label}</strong>
              <span>{template.detail}</span>
              <small>Use template <span aria-hidden="true">?</span></small>
            </button>
          ))}
        </div>
        {pendingTemplate && (
          <div className={styles.replaceNotice} role="alert">
            <div>
              <strong>Replace your unsaved draft?</strong>
              <span>"{pendingTemplate.label}" will replace the text in the editor. The live prompt will stay as it is until you save.</span>
            </div>
            <div className={styles.buttons}>
              <button className={styles.secondaryButton} type="button" onClick={() => setPendingTemplate(null)}>Keep draft</button>
              <button
                className={styles.primaryButton}
                type="button"
                onClick={() => {
                  setPrompt(pendingTemplate.prompt);
                  setPendingTemplate(null);
                  setJustSaved(false);
                  setError(null);
                }}
              >
                Replace draft
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

