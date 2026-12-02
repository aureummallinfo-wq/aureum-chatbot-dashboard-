"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/dashboard-primitives";
import type { AnswerEnvelope } from "@/lib/ai/answer-service";

type TestResponse = AnswerEnvelope & {
  mode: "local_simulation" | "private_engine";
  elapsedMs: number;
};
type TestMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  time: string;
  evidence?: TestResponse;
};

const prompts = [
  "What is the studio starting price?",
  "Where is Aureum located?",
  "Are units available right now?",
  "What are the office hours?",
];

function timeLabel() {
  return new Intl.DateTimeFormat("en-PK", { hour: "2-digit", minute: "2-digit" }).format(new Date());
}

function responseError(value: unknown) {
  if (!value || typeof value !== "object" || !("error" in value)) return "The test reply could not be loaded.";
  const error = value.error;
  return error && typeof error === "object" && "message" in error && typeof error.message === "string"
    ? error.message
    : "The test reply could not be loaded.";
}

function isTestMode(value: unknown): value is TestResponse["mode"] {
  return value === "local_simulation" || value === "private_engine";
}

function runtimeLabel(evidence: TestResponse | null) {
  if (!evidence) return "Aureum policy gateway";
  return evidence.mode === "private_engine" ? "Private AI engine" : "Local policy engine";
}

function providerLabel(evidence: TestResponse | null) {
  if (!evidence) return "Waiting for a message";
  if (evidence.provider.mode === "model") return "Engine response accepted";
  if (evidence.provider.mode === "deterministic_fallback") return "Deterministic safety fallback";
  return "Deterministic policy";
}

export function ChatTestWidget({ enabled }: { enabled: boolean }) {
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<TestMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastEvidence, setLastEvidence] = useState<TestResponse | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messages.length || pending) {
      const list = messageListRef.current;
      if (list) list.scrollTop = list.scrollHeight;
    }
  }, [messages, pending]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function reset() {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setDraft("");
    setPending(false);
    setError(null);
    setLastEvidence(null);
  }

  async function send(text: string) {
    const message = text.trim();
    if (!enabled || pending || !message || message.length > 2_000) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setDraft("");
    setError(null);
    setPending(true);
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: "user", text: message, time: timeLabel() }]);

    try {
      const result = await fetch("/api/internal/studio/test-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, channel: "website", offerHumanFollowUp: false }),
        cache: "no-store",
        signal: controller.signal,
      });
      const body: unknown = await result.json();
      if (!result.ok) throw new Error(responseError(body));
      const answer = body as TestResponse;
      if (!isTestMode(answer.mode) || !answer.reply?.message) throw new Error("The test reply was incomplete.");
      setMessages((current) => [...current, {
        id: crypto.randomUUID(),
        role: "assistant",
        text: [answer.reply.message, answer.reply.followUp].filter(Boolean).join("\n\n"),
        time: timeLabel(),
        evidence: answer,
      }]);
      setLastEvidence(answer);
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught.message : "The test reply could not be loaded.");
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setPending(false);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <div className="testLabGrid">
      <section className="testChatPanel" aria-labelledby="test-chat-heading">
        <div className="testChatHeader">
          <div className="testChatIdentity"><span><Icon name="agent" size={20} /></span><div><h2 id="test-chat-heading">Aureum Concierge</h2><p>Website channel · {runtimeLabel(lastEvidence)}</p></div></div>
          <span className={`statusBadge ${!enabled ? "statusNeutral" : lastEvidence?.provider.mode === "deterministic_fallback" ? "statusGold" : "statusSuccess"}`}><span />{!enabled ? "Local only" : lastEvidence?.provider.mode === "deterministic_fallback" ? "Safe fallback" : lastEvidence?.mode === "private_engine" ? "Private engine" : "Ready to test"}</span>
        </div>

        <div className="testChatMessages" ref={messageListRef} role="log" aria-label="Test conversation" aria-live="polite" aria-relevant="additions text">
          {messages.length === 0 ? (
            <div className="testChatWelcome">
              <span><Icon name="studio" size={23} /></span>
              <h3>Test the customer experience.</h3>
              <p>Ask about Aureum pricing, location, hours, or an uncertain claim. Every reply is checked against approved knowledge and policy, whether it uses the private engine or the local deterministic path.</p>
              <div className="testPromptGrid" aria-label="Example questions">
                {prompts.map((prompt) => <button type="button" key={prompt} onClick={() => void send(prompt)} disabled={!enabled || pending}>{prompt}<Icon name="arrow" size={14} /></button>)}
              </div>
            </div>
          ) : messages.map((item) => (
            <article className={`testMessage testMessage-${item.role}`} key={item.id}>
              <span className="testMessageAvatar" aria-hidden="true">{item.role === "assistant" ? "A" : "T"}</span>
              <div className="testMessageBody"><div className="testMessageMeta"><strong>{item.role === "assistant" ? "Aureum Concierge" : "Tester"}</strong><time>{item.time}</time></div><p>{item.text}</p>{item.evidence ? <span className="testMessageTrace">{item.evidence.reply.disposition.replaceAll("_", " ")} · {item.evidence.elapsedMs} ms · {item.evidence.reply.factIds.length} approved facts · {providerLabel(item.evidence)}</span> : null}</div>
            </article>
          ))}
          {pending ? <div className="testChatTyping" role="status"><span /><span /><span /> Checking approved knowledge…</div> : null}
        </div>

        <div className="testChatComposer">
          {error ? <p className="testChatError" role="alert">{error} <button type="button" onClick={() => void send(messages.filter((item) => item.role === "user").at(-1)?.text ?? draft)} disabled={pending}>Retry</button></p> : null}
          <form onSubmit={submit}>
            <label className="visuallyHidden" htmlFor="test-chat-input">Message to test</label>
            <textarea id="test-chat-input" rows={2} maxLength={2_000} placeholder={enabled ? "Ask Aureum a question…" : "Available when the local development server is running"} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} disabled={!enabled || pending} />
            <button type="submit" aria-label="Send test message" disabled={!enabled || pending || !draft.trim()}><Icon name="arrow" size={18} /></button>
          </form>
          <div className="testComposerFooter"><span>Enter to send · Shift+Enter for a new line</span><button type="button" onClick={reset} disabled={messages.length === 0 && !pending && !error}>Reset test</button></div>
        </div>
      </section>

      <aside className="testEvidencePanel" aria-labelledby="test-evidence-heading">
        <div className="testEvidenceHeading"><span><Icon name="shield" size={19} /></span><div><p>Response inspector</p><h2 id="test-evidence-heading">Evidence in real time</h2></div></div>
        <p className="testEvidenceIntro">Each reply shows the exact policy outcome and approved knowledge references. The visible transcript stays in this browser tab; private-engine requests may also be retained under the engine administrator&apos;s retention policy.</p>
        <dl className="testEvidenceList">
          <div><dt>Mode</dt><dd>{lastEvidence ? runtimeLabel(lastEvidence) : "Waiting for a message"}</dd></div>
          <div><dt>Provider</dt><dd>{providerLabel(lastEvidence)}</dd></div>
          <div><dt>Model</dt><dd title={lastEvidence?.provider.model ?? undefined}>{lastEvidence?.provider.model ?? "Deterministic policy"}</dd></div>
          <div><dt>Channel</dt><dd>Website</dd></div>
          <div><dt>Response</dt><dd>{lastEvidence?.reply.disposition.replaceAll("_", " ") ?? "Waiting for a message"}</dd></div>
          <div><dt>Language</dt><dd>{lastEvidence?.reply.language ?? "—"}</dd></div>
          <div><dt>Policy</dt><dd title={lastEvidence?.reply.policyVersion}>{lastEvidence?.reply.policyVersion ?? "—"}</dd></div>
          <div><dt>Knowledge</dt><dd title={lastEvidence?.retrieval.releaseId}>{lastEvidence?.retrieval.releaseId ?? "—"}</dd></div>
          <div><dt>Latency</dt><dd>{lastEvidence ? `${lastEvidence.elapsedMs} ms` : "—"}</dd></div>
        </dl>
        <div className="testEvidenceSources"><h3>Approved fact IDs</h3>{lastEvidence?.reply.factIds.length ? <ul>{lastEvidence.reply.factIds.map((id) => <li key={id}>{id}</li>)}</ul> : <p>{lastEvidence ? "No approved facts used for this response." : "References appear after the first reply."}</p>}</div>
        <div className="testEvidenceSources"><h3>Safety flags</h3>{lastEvidence?.reply.safetyFlags.length ? <ul>{lastEvidence.reply.safetyFlags.map((flag) => <li key={flag}>{flag.replaceAll("_", " ")}</li>)}</ul> : <p>{lastEvidence ? "No safety flags on the latest reply." : "Policy signals appear here."}</p>}</div>
        <div className="testEvidenceNotice"><Icon name="lock" size={16} /><p>{lastEvidence?.mode === "private_engine" ? lastEvidence.provider.mode === "model" ? "The private engine returned the exact Aureum-approved draft. Any added, removed, or paraphrased claim would have triggered the deterministic safety fallback. There is no cross-message memory, lead, or CRM write." : "The private engine did not return the exact Aureum-approved draft, so Aureum used its deterministic safety fallback. There is no cross-message memory, lead, or CRM write." : "Each question is evaluated independently through local knowledge and deterministic policy. There is no cross-message memory, model call, lead, or CRM write."} This is not a deployed agent session.</p></div>
      </aside>
    </div>
  );
}
