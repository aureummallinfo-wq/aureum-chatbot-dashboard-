"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/dashboard-primitives";
import styles from "@/app/studio/test-lab/test-lab.module.css";

type WidgetLocale = "en" | "ur" | "ur-Latn";

const LANGUAGE_LABELS: Record<WidgetLocale, string> = { en: "English", ur: "اردو", "ur-Latn": "Roman Urdu" };

type PreviewResponse = {
  mode: "widget_preview";
  reply: string;
  elapsedMs: number;
  model: string | null;
  locale: WidgetLocale;
  answerMode: "model" | "knowledge_gap" | "knowledge_unavailable" | "policy_fallback";
  promptSource: "custom" | "default";
  knowledge: {
    status: "matched" | "none" | "unavailable";
    matchedChunks: number;
  };
};

type Run = {
  id: string;
  question: string;
  locale: WidgetLocale;
  createdAt: string;
  status: "pending" | "success" | "error";
  result?: PreviewResponse;
  error?: string;
};

const PRESETS: Record<WidgetLocale, Array<{ label: string; question: string }>> = {
  en: [
    { label: "Starting price", question: "What is the starting price for a studio apartment?" },
    { label: "Location", question: "Where is Aureum Mall & Residences located?" },
    { label: "Availability", question: "Is a studio unit available right now?" },
    { label: "Unconfirmed offer", question: "Can you confirm a discount for me today?" },
  ],
  ur: [
    { label: "ابتدائی قیمت", question: "اسٹوڈیو اپارٹمنٹ کی ابتدائی قیمت کیا ہے؟" },
    { label: "مقام", question: "اوریم مال اینڈ ریزیڈنسز کہاں واقع ہے؟" },
    { label: "دستیابی", question: "کیا اس وقت اسٹوڈیو یونٹ دستیاب ہے؟" },
    { label: "رعایت", question: "کیا آپ آج میرے لیے رعایت کی تصدیق کر سکتے ہیں؟" },
  ],
  "ur-Latn": [
    { label: "Shuruati qeemat", question: "Studio apartment ki shuruati qeemat kya hai?" },
    { label: "Maqam", question: "Aureum Mall kahan waqay hai?" },
    { label: "Dastiyabi", question: "Kya studio unit abhi dastiyab hai?" },
    { label: "Discount", question: "Kya aap aaj mere liye discount confirm kar sakte hain?" },
  ],
};

function isPreviewResponse(value: unknown): value is PreviewResponse {
  if (!value || typeof value !== "object") return false;
  const data = value as Record<string, unknown>;
  const knowledge = data.knowledge;
  if (!knowledge || typeof knowledge !== "object") return false;
  const source = knowledge as Record<string, unknown>;
  return data.mode === "widget_preview"
    && typeof data.reply === "string"
    && typeof data.elapsedMs === "number"
    && (data.model === null || typeof data.model === "string")
    && ["en", "ur", "ur-Latn"].includes(String(data.locale))
    && ["model", "knowledge_gap", "knowledge_unavailable", "policy_fallback"].includes(String(data.answerMode))
    && (data.promptSource === "custom" || data.promptSource === "default")
    && ["matched", "none", "unavailable"].includes(String(source.status))
    && typeof source.matchedChunks === "number";
}

function errorMessage(value: unknown, status: number) {
  if (value && typeof value === "object" && "error" in value) {
    const error = value.error;
    if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  }
  if (status === 503) return "The AI provider is not configured for this workspace.";
  if (status === 502) return "The AI provider could not return a reply. Try again.";
  return "This preview could not complete. Try again.";
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat("en-PK", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function answerModeLabel(mode: PreviewResponse["answerMode"]) {
  if (mode === "knowledge_gap") return "Safe reply · no matching knowledge";
  if (mode === "knowledge_unavailable") return "Safe reply · knowledge unavailable";
  if (mode === "policy_fallback") return "Safe reply · provider answer rejected";
  return "Provider answer · numeric check passed";
}

function knowledgeLabel(result: PreviewResponse) {
  if (result.knowledge.status === "unavailable") return "Unavailable during this run";
  if (result.knowledge.status === "none") return "No matching document chunks";
  return `${result.knowledge.matchedChunks} matching chunk${result.knowledge.matchedChunks === 1 ? "" : "s"}`;
}

export function ChatTestWidget() {
  const [draft, setDraft] = useState("");
  const [locale, setLocale] = useState<WidgetLocale>("en");
  const [runs, setRuns] = useState<Run[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const selected = runs.find((run) => run.id === selectedId) ?? null;
  const busy = pendingId !== null;

  function reset() {
    abortRef.current?.abort();
    abortRef.current = null;
    setRuns([]);
    setSelectedId(null);
    setPendingId(null);
    setDraft("");
    setCopyStatus(null);
    inputRef.current?.focus();
  }

  async function send(value: string, runLocale: WidgetLocale = locale) {
    const question = value.trim();
    if (!question || question.length > 2_000 || abortRef.current) return;

    const controller = new AbortController();
    abortRef.current = controller;
    const id = crypto.randomUUID();
    const run: Run = { id, question, locale: runLocale, createdAt: new Date().toISOString(), status: "pending" };
    setRuns((current) => [run, ...current]);
    setSelectedId(id);
    setPendingId(id);
    setCopyStatus(null);
    setDraft("");

    try {
      const response = await fetch("/api/studio/test-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, locale: runLocale }),
        cache: "no-store",
        signal: controller.signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(body, response.status));
      if (!isPreviewResponse(body) || !body.reply.trim() || body.locale !== runLocale) throw new Error("The preview response was incomplete.");
      setRuns((current) => current.map((item) => item.id === id ? { ...item, status: "success", result: body } : item));
    } catch (cause) {
      if (!controller.signal.aborted) {
        setRuns((current) => current.map((item) => item.id === id
          ? { ...item, status: "error", error: cause instanceof Error ? cause.message : "The preview could not complete." }
          : item));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setPendingId(null);
        inputRef.current?.focus();
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  async function copyReply() {
    if (selected?.status !== "success" || !selected.result) return;
    try {
      await navigator.clipboard.writeText(selected.result.reply);
      setCopyStatus("Copied");
    } catch {
      setCopyStatus("Copy unavailable");
    }
  }

  return (
    <section className={styles.testWorkspace} aria-label="Manual chatbot preview">
      <div className={styles.previewPanel}>
        <div className={styles.panelHeader}>
          <div className={styles.panelHeading}>
            <span className={styles.panelIcon}><Icon name="test" size={19} /></span>
            <div>
              <span className={styles.eyebrow}>Manual preview</span>
              <h2>Question & response</h2>
            </div>
          </div>
          <span className={styles.scopeBadge}>Isolated turn</span>
        </div>
        <div className={styles.languageBar}>
          <span id="test-lab-language-label">Response language</span>
          <div className={styles.languageOptions} role="group" aria-labelledby="test-lab-language-label">
            {(["en", "ur", "ur-Latn"] as const).map((option) => (
              <button key={option} type="button" aria-pressed={locale === option} disabled={busy}
                className={locale === option ? styles.languageActive : undefined}
                onClick={() => setLocale(option)}>{LANGUAGE_LABELS[option]}</button>
            ))}
          </div>
        </div>

        <div className={styles.previewBody} aria-live="polite">
          {!selected ? (
            <div className={styles.welcome}>
              <span className={styles.welcomeIcon}><Icon name="studio" size={26} /></span>
              <h3>See what the widget would answer.</h3>
              <p>Test one question against the current widget prompt and workspace knowledge. If no knowledge matches, the assistant gives a safe fallback without calling the provider.</p>
              <span className={styles.welcomeHint}>Try a preset below or write your own question.</span>
            </div>
          ) : (
            <div className={styles.runContent} key={selected.id}>
              <div className={styles.questionBlock}>
                <span>YOUR TEST QUESTION</span>
                <p lang={selected.locale === "ur-Latn" ? "ur-Latn" : selected.locale} dir={selected.locale === "ur" ? "rtl" : "ltr"}>{selected.question}</p>
              </div>
              {selected.status === "pending" ? (
                <div className={styles.pendingBlock} role="status">
                  <span className={styles.spinner} aria-hidden="true" />
                  <div><strong>Checking the widget response…</strong><p>Using the current language and workspace knowledge.</p></div>
                </div>
              ) : selected.status === "error" ? (
                <div className={styles.errorBlock} role="alert">
                  <span className={styles.errorIcon}><Icon name="help" size={19} /></span>
                  <div>
                    <strong>Preview unavailable</strong>
                    <p>{selected.error}</p>
                    <button type="button" className={styles.inlineAction} onClick={() => void send(selected.question, selected.locale)} disabled={busy}>Retry this question <Icon name="arrow" size={14} /></button>
                  </div>
                </div>
              ) : selected.result ? (
                <div className={styles.answerBlock}>
                  <div className={styles.answerHeader}>
                    <span className={styles.answerIdentity}><span>A</span><strong>Aureum assistant</strong></span>
                    <span className={styles.responseTime}>{selected.result.elapsedMs} ms</span>
                  </div>
                  <p lang={selected.locale === "ur-Latn" ? "ur-Latn" : selected.locale} dir={selected.locale === "ur" ? "rtl" : "ltr"}>{selected.result.reply}</p>
                  <div className={styles.answerFooter}>
                    <span>{answerModeLabel(selected.result.answerMode)} · no customer record</span>
                    <button type="button" className={styles.inlineAction} onClick={() => void copyReply()}>{copyStatus ?? "Copy answer"}</button>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className={styles.composer}>
          <div className={styles.presetHeading}><span>QUICK SCENARIOS</span><span>Choose a question to run</span></div>
          <div className={styles.presets}>
            {PRESETS[locale].map((preset) => (
              <button key={preset.label} type="button" onClick={() => void send(preset.question)} disabled={busy} title={preset.question}>
                {preset.label} <Icon name="arrow" size={13} />
              </button>
            ))}
          </div>
          <form onSubmit={submit}>
            <label htmlFor="test-lab-question">Custom question</label>
            <div className={styles.inputShell}>
              <textarea
                id="test-lab-question"
                ref={inputRef}
                rows={2}
                maxLength={2_000}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder={locale === "ur" ? "اوریم کے بارے میں سوال لکھیں…" : locale === "ur-Latn" ? "Aureum ke baare mein sawal likhein…" : "Ask Aureum a customer question…"}
                lang={locale === "ur-Latn" ? "ur-Latn" : locale}
                dir={locale === "ur" ? "rtl" : "ltr"}
                disabled={busy}
                aria-describedby="test-lab-input-help"
              />
              <button type="submit" className={styles.sendButton} disabled={busy || !draft.trim()} aria-label="Run preview">
                <Icon name="arrow" size={17} />
              </button>
            </div>
            <div className={styles.composerMeta}>
              <span id="test-lab-input-help">Enter to run · Shift+Enter for a new line</span>
              <span>{draft.length.toLocaleString()} / 2,000</span>
            </div>
          </form>
        </div>
      </div>

      <aside className={styles.sideColumn} aria-label="Preview evidence and run history">
        <section className={styles.evidencePanel} aria-labelledby="preview-evidence-heading">
          <div className={styles.panelHeader}>
            <div className={styles.panelHeading}>
              <span className={styles.panelIcon}><Icon name="shield" size={19} /></span>
              <div><span className={styles.eyebrow}>Run evidence</span><h2 id="preview-evidence-heading">Response details</h2></div>
            </div>
          </div>
          {selected?.status === "success" && selected.result ? (
            <dl className={styles.evidenceList}>
              <div><dt>Mode</dt><dd>{answerModeLabel(selected.result.answerMode)}</dd></div>
              <div><dt>Language</dt><dd>{LANGUAGE_LABELS[selected.result.locale]}</dd></div>
              <div><dt>Provider model</dt><dd title={selected.result.model ?? undefined}>{selected.result.model ?? "Not used"}</dd></div>
              <div><dt>Prompt</dt><dd>{selected.result.promptSource === "custom" ? "Custom widget prompt" : "Default widget prompt"}</dd></div>
              <div><dt>Knowledge</dt><dd className={selected.result.knowledge.status === "unavailable" ? styles.attention : undefined}>{knowledgeLabel(selected.result)}</dd></div>
              <div><dt>Elapsed</dt><dd>{selected.result.elapsedMs} ms</dd></div>
              <div><dt>Conversation memory</dt><dd>None · isolated turn</dd></div>
            </dl>
          ) : (
            <div className={styles.evidenceEmpty}>
              <strong>{selected?.status === "pending" ? "Checking the response" : selected?.status === "error" ? "No response for this run" : "No run selected"}</strong>
              <p>{selected?.status === "error" ? "Retry the question to inspect a response." : "Response details appear after a successful preview."}</p>
            </div>
          )}
          <div className={styles.boundaryNote}><Icon name="lock" size={16} /><p>Run history stays in this tab. Questions with matching workspace knowledge may be sent to the configured AI provider under its retention policy. Knowledge gaps use a local fallback. No customer conversation, lead, or CRM record is created.</p></div>
        </section>

        <section className={styles.historyPanel} aria-labelledby="run-history-heading">
          <div className={styles.historyHeader}>
            <div><span className={styles.eyebrow}>This tab only</span><h2 id="run-history-heading">Run history <span>{runs.length}</span></h2></div>
            <button type="button" onClick={reset} disabled={runs.length === 0} className={styles.clearButton}>Clear</button>
          </div>
          {runs.length === 0 ? (
            <div className={styles.historyEmpty}>Your test questions will appear here until you refresh or clear this tab.</div>
          ) : (
            <ol className={styles.historyList}>
              {runs.map((run) => (
                <li key={run.id}>
                  <button type="button" className={`${styles.historyButton} ${selectedId === run.id ? styles.historySelected : ""}`} onClick={() => { setSelectedId(run.id); setCopyStatus(null); }} aria-current={selectedId === run.id ? "true" : undefined}>
                    <span className={styles.historyTop}><strong>{run.question}</strong><time dateTime={run.createdAt}>{timeLabel(run.createdAt)}</time></span>
                    <span className={`${styles.runState} ${run.status === "success" ? styles.runSuccess : run.status === "error" ? styles.runError : styles.runPending}`}>{run.status === "success" ? "Response" : run.status === "error" ? "Error" : "Running"}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      </aside>
    </section>
  );
}
