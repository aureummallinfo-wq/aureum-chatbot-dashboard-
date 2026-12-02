"use client";

import { useCallback, useEffect, useState } from "react";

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
      <div className="promptLoadCard" role={error ? "alert" : "status"}>
        <span>{loading ? "Loading live prompt…" : error}</span>
        {!loading && (
          <button className="promptSecondaryButton" type="button" onClick={() => void loadPrompt()}>
            Retry loading
          </button>
        )}
        <style>{editorStyles}</style>
      </div>
    );
  }

  return (
    <div className="promptWorkspace">
      <div className="promptEditorCard">
        <div className="promptToolbar">
          <div>
            <span className="promptOverline">WIDGET INSTRUCTION</span>
            <h2>Live system prompt</h2>
          </div>
          <span className={`promptStatus ${dirty ? "promptStatusDraft" : "promptStatusLive"}`} role="status" aria-live="polite">
            <span aria-hidden="true" className="promptStatusDot" />
            {status}
          </span>
        </div>

        <label className="promptLabel" htmlFor="aureum-system-prompt">Instructions</label>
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
        <div className="promptEditorMeta">
          <span id="prompt-guidance">
            {prompt.trim()
              ? "Saving updates the customer chat widget immediately."
              : "An empty prompt uses the widget's default instructions."}
          </span>
          <span id="prompt-character-count">{prompt.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}</span>
        </div>

        {error && <p className="promptError" role="alert">{error}</p>}

        <div className="promptActionBar">
          <span className="promptActionHint">Changes are live after you save.</span>
          <div className="promptButtons">
            <button
              className="promptSecondaryButton"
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
            <button className="promptPrimaryButton" type="button" onClick={() => void savePrompt()} disabled={!dirty || saving}>
              {saving ? "Saving…" : "Save to widget"}
            </button>
          </div>
        </div>
      </div>

      <section className="promptTemplateSection" aria-labelledby="prompt-templates-title">
        <div className="promptTemplateHeader">
          <div>
            <span className="promptOverline">STARTING POINTS</span>
            <h2 id="prompt-templates-title">Aureum templates</h2>
          </div>
          <p>Choose a starting instruction, refine the draft, then save it to the widget.</p>
        </div>
        <div className="promptTemplateGrid">
          {TEMPLATES.map((template) => (
            <button
              className="promptTemplateCard"
              key={template.label}
              type="button"
              onClick={() => chooseTemplate(template)}
              disabled={saving}
            >
              <strong>{template.label}</strong>
              <span>{template.detail}</span>
              <small>Use template <span aria-hidden="true">↗</span></small>
            </button>
          ))}
        </div>
        {pendingTemplate && (
          <div className="promptReplaceNotice" role="alert">
            <div>
              <strong>Replace your unsaved draft?</strong>
              <span>“{pendingTemplate.label}” will replace the text in the editor. The live prompt will stay as it is until you save.</span>
            </div>
            <div className="promptButtons">
              <button className="promptSecondaryButton" type="button" onClick={() => setPendingTemplate(null)}>Keep draft</button>
              <button
                className="promptPrimaryButton"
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
      <style>{editorStyles}</style>
    </div>
  );
}

const editorStyles = `
.promptWorkspace { display: grid; gap: 24px; min-width: 0; }
.promptEditorCard, .promptLoadCard { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; box-shadow: var(--shadow-sm); padding: 24px; min-width: 0; }
.promptLoadCard { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; color: var(--muted); }
.promptToolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
.promptOverline { display: block; font-size: 11px; line-height: 1.3; font-weight: 700; letter-spacing: .09em; color: var(--gold); margin-bottom: 6px; }
.promptToolbar h2, .promptTemplateHeader h2 { color: var(--ink); font-size: 18px; line-height: 1.3; letter-spacing: -.02em; }
.promptStatus { display: inline-flex; gap: 7px; align-items: center; border-radius: 999px; padding: 6px 10px; font-size: 12px; font-weight: 700; white-space: nowrap; }
.promptStatusLive { color: var(--green); background: var(--green-soft); }
.promptStatusDraft { color: var(--amber); background: var(--amber-soft); }
.promptStatusDot { background: currentColor; width: 6px; height: 6px; border-radius: 50%; }
.promptLabel { display: block; color: var(--ink-soft); font-size: 13px; font-weight: 700; margin-bottom: 8px; }
.promptEditorCard textarea { display: block; width: 100%; min-height: 220px; padding: 16px; border: 1px solid var(--line); border-radius: 10px; color: var(--ink); background: #fbfcfd; font: 14px/1.65 var(--font-body); resize: vertical; }
.promptEditorCard textarea:focus { outline: 3px solid #93c5fd; outline-offset: 2px; border-color: var(--blue); }
.promptEditorCard textarea:disabled { opacity: .7; }
.promptEditorMeta { display: flex; justify-content: space-between; gap: 12px; margin-top: 9px; color: var(--muted); font-size: 12px; }
.promptEditorMeta span:last-child { white-space: nowrap; font-variant-numeric: tabular-nums; }
.promptError { margin-top: 16px; color: var(--danger); background: var(--danger-soft); border-radius: 8px; padding: 10px 12px; font-size: 13px; }
.promptActionBar { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; padding-top: 20px; margin-top: 20px; border-top: 1px solid var(--line-soft); }
.promptActionHint { color: var(--muted); font-size: 12px; }
.promptButtons { display: flex; gap: 9px; flex-wrap: wrap; align-items: center; }
.promptPrimaryButton, .promptSecondaryButton { border-radius: 8px; min-height: 38px; padding: 8px 14px; font-size: 13px; font-weight: 700; transition: background var(--transition), border-color var(--transition); }
.promptPrimaryButton { color: #fff; background: var(--primary); border: 1px solid var(--primary); }
.promptPrimaryButton:hover:not(:disabled) { background: var(--primary-hover); }
.promptSecondaryButton { color: var(--ink-soft); background: var(--surface); border: 1px solid var(--line); }
.promptSecondaryButton:hover:not(:disabled) { border-color: var(--muted-cool); background: var(--line-soft); }
.promptTemplateSection { min-width: 0; }
.promptTemplateHeader { display: flex; justify-content: space-between; gap: 12px 24px; align-items: end; margin-bottom: 14px; flex-wrap: wrap; }
.promptTemplateHeader p { max-width: 370px; color: var(--muted); font-size: 12px; }
.promptTemplateGrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 215px), 1fr)); gap: 12px; }
.promptTemplateCard { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 7px; min-width: 0; min-height: 132px; padding: 16px; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: var(--shadow-sm); }
.promptTemplateCard:hover:not(:disabled), .promptTemplateCard:focus-visible { border-color: var(--gold-bright); box-shadow: var(--shadow-md); }
.promptTemplateCard strong { font-size: 14px; }
.promptTemplateCard > span { color: var(--muted); font-size: 12px; line-height: 1.45; }
.promptTemplateCard small { margin-top: auto; color: var(--gold); font-weight: 700; font-size: 11px; }
.promptReplaceNotice { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-top: 12px; padding: 14px 16px; border: 1px solid #f7cd87; border-radius: 10px; background: #fffaeb; }
.promptReplaceNotice > div:first-child { display: grid; gap: 3px; min-width: 0; }
.promptReplaceNotice strong { color: var(--ink); font-size: 13px; }
.promptReplaceNotice span { color: var(--muted); font-size: 12px; }
@media (max-width: 600px) {
  .promptEditorCard { padding: 18px; }
  .promptToolbar { flex-direction: column; margin-bottom: 18px; }
  .promptEditorMeta { flex-wrap: wrap; }
  .promptActionBar { align-items: stretch; }
  .promptActionHint { width: 100%; }
}
`;
