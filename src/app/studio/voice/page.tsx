import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { getVoiceReadiness } from "@/lib/voice/readiness";
import type { VoiceAdapterState } from "@/lib/voice/contracts";

export const dynamic = "force-dynamic";

const adapters = [
  { key: "web_voice", label: "Browser voice", detail: "WebRTC microphone session inside the Aureum website." },
  { key: "callback_request", label: "Callback request", detail: "Consented CRM task when voice is unavailable or declined." },
  { key: "inbound_phone", label: "Inbound phone", detail: "Aureum test number routed through the selected provider." },
  { key: "outbound_follow_up", label: "Outbound follow-up", detail: "Explicitly consented calls only; never cold auto-dialing." },
  { key: "sip_gateway", label: "SIP gateway", detail: "Provider-neutral abstraction for future custom telephony." },
] as const;

const runtime = [
  { label: "Speech recognition", detail: "English, Urdu, and Roman Urdu vocabulary with Aureum term boosting." },
  { label: "Turn detection", detail: "Silence, speech end, interruption, noise, and disconnect signals." },
  { label: "Governed orchestration", detail: "The same agent version, knowledge release, policy, tools, and CRM contract." },
  { label: "Speech synthesis", detail: "Approved voice output with bounded latency and safe failure handling." },
] as const;

const scenarioGates = [
  ["Interruption / barge-in", "Customer speech stops AI playback; the new turn is sequenced once."],
  ["Silence and background noise", "Prompt once, then offer callback or end without inventing intent."],
  ["Voicemail", "Do not leave promotional content without an approved outbound policy."],
  ["DTMF", "Accept only documented keys; never collect payment credentials."],
  ["Disconnect", "Close the media session and retain only approved operational evidence."],
  ["Provider failure", "Fail closed to a callback request or safe end; no hidden rerouting."],
] as const;

function adapterBadge(state: VoiceAdapterState) {
  if (state === "active") return { label: "Active", className: "statusSuccess" };
  if (state === "nonproduction_ready") return { label: "Test ready", className: "statusInfo" };
  if (state === "configured") return { label: "Configured", className: "statusGold" };
  return { label: "Planned", className: "statusNeutral" };
}

export default function VoicePage() {
  const readiness = getVoiceReadiness();
  const status = readiness.state === "nonproduction_ready"
    ? { label: "Non-production ready", className: "statusInfo" }
    : readiness.state === "activation_gated"
      ? { label: "Activation gated", className: "statusWarning" }
      : { label: "Safely disabled", className: "statusGold" };

  return (
    <DashboardShell active="studio">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero voiceHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Voice and telephony</PageEyebrow>
            <h1>One Aureum intelligence layer, ready to speak when governance is ready.</h1>
            <p>Design browser voice, callback, inbound phone, consented outbound, and SIP adapters around the same agent and customer-safe policy—without activating a provider or spending call budget.</p>
          </div>
          <div className="pageHeroActions"><span className={`statusBadge ${status.className}`}><span />{status.label}</span></div>
        </section>

        <section className="securityBanner voiceSecurityBanner" aria-labelledby="voice-boundary-heading">
          <span className="securityBannerIcon"><Icon name="lock" size={21} /></span>
          <div><p>Activation boundary</p><h2 id="voice-boundary-heading">No microphone, phone number, recording, or provider connection is active.</h2><span>Provider selection, legal approval, spoken disclosure, a test number, a bounded budget, backup routing, and browser identity must all pass first.</span></div>
          <span className="statusBadge statusSuccess"><span />No calls placed</span>
        </section>

        <section className="metricGrid" aria-label="Voice governance metrics">
          <article className="metricCard"><span className="metricIcon metricIcon-gold"><Icon name="voice" /></span><strong className="metricValue">5</strong><h2>Channel adapters</h2><p>Each adapter is independently gated and currently non-production.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-emerald"><Icon name="globe" /></span><strong className="metricValue">3</strong><h2>Language modes</h2><p>English, Urdu, and Roman Urdu remain one release obligation.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-blue"><Icon name="flow" /></span><strong className="metricValue">4</strong><h2>Runtime components</h2><p>Speech recognition, turn detection, orchestration, and synthesis.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-violet"><Icon name="shield" /></span><strong className="metricValue">0</strong><h2>Stored audio by default</h2><p>Recording and transcript storage require separate documented approval.</p></article>
        </section>

        <section className="readinessStrip" aria-label="Voice activation readiness">
          <article className="readinessItem"><span><Icon name="integration" /></span><div><small>Provider</small><strong>{readiness.provider.configured ? "Configured" : "Not selected"}</strong></div></article>
          <article className="readinessItem"><span><Icon name="audit" /></span><div><small>Legal review</small><strong>{readiness.gates.legalApproval ? "Recorded" : "Required"}</strong></div></article>
          <article className="readinessItem"><span><Icon name="voice" /></span><div><small>Spoken disclosure</small><strong>{readiness.gates.disclosure ? "Approved" : "Required"}</strong></div></article>
          <article className="readinessItem"><span><Icon name="conversation" /></span><div><small>Test number</small><strong>{readiness.gates.testNumber ? "Assigned" : "Not assigned"}</strong></div></article>
          <article className="readinessItem"><span><Icon name="shield" /></span><div><small>Call budget</small><strong>{readiness.gates.testBudget ? "Bounded" : "Not approved"}</strong></div></article>
        </section>

        <section className="contentSection" aria-labelledby="voice-adapters-heading">
          <SectionHeading eyebrow="Channel adapters" title="Five release states, no implied activation" description="An adapter becomes active only after its provider, consent, test, security, and operational evidence is approved." action={<span className="sectionMeta">Provider neutral</span>} headingId="voice-adapters-heading" />
          <div className="voiceAdapterGrid">
            {adapters.map((adapter) => {
              const presentation = adapterBadge(readiness.adapters[adapter.key]);
              return <article className="moduleCard voiceAdapterCard" key={adapter.key}><div className="moduleCardTop"><span className="moduleIcon"><Icon name={adapter.key === "callback_request" ? "conversation" : "voice"} /></span><span className={`statusBadge ${presentation.className}`}><span />{presentation.label}</span></div><div><h3>{adapter.label}</h3><p>{adapter.detail}</p></div><div className="moduleCardFooter"><span>{adapter.key.replaceAll("_", " ")}</span><Icon name="lock" size={15} /></div></article>;
            })}
          </div>
        </section>

        <section className="contentSection" aria-labelledby="voice-runtime-heading">
          <SectionHeading eyebrow="Realtime runtime" title="Four components, one governed answer" description="Voice changes the input and output media; it does not create another policy, knowledge base, agent, or CRM pipeline." headingId="voice-runtime-heading" />
          <div className="voiceRuntimeRail">
            {runtime.map((component, index) => <article key={component.label}><span>{String(index + 1).padStart(2, "0")}</span><h3>{component.label}</h3><p>{component.detail}</p></article>)}
          </div>
        </section>

        <section className="dashboardSplit contentSection" aria-label="Media governance and activation blockers">
          <div className="surfacePanel">
            <SectionHeading eyebrow="Failure scenarios" title="Test difficult calls before normal calls" description="Every media and telephony edge case has a deterministic safe disposition." />
            <div className="voiceScenarioList">
              {scenarioGates.map(([title, detail]) => <div key={title}><span><Icon name="check" size={15} /></span><p><strong>{title}</strong><small>{detail}</small></p></div>)}
            </div>
          </div>
          <aside className="contractPanel voiceContractPanel">
            <div className="contractGlow" />
            <div className="contractHeader"><span className="panelIcon"><Icon name="shield" /></span><span className="statusBadge statusOnDark"><span />Fail closed</span></div>
            <p className="contractLabel">Media governance</p>
            <h2>Audio processing is not permission to retain audio.</h2>
            <code>{readiness.governanceVersion}</code>
            <dl className="detailList"><div><dt>Recording</dt><dd>{readiness.media.recording}</dd></div><div><dt>Transcript storage</dt><dd>{readiness.media.transcriptStorage}</dd></div><div><dt>Customer interruption</dt><dd>Allowed</dd></div><div><dt>Live takeover</dt><dd>Disabled</dd></div><div><dt>Provider failure</dt><dd>Callback or safe end</dd></div></dl>
          </aside>
        </section>

        <section className="contentSection" aria-labelledby="voice-blockers-heading">
          <SectionHeading eyebrow="Activation checklist" title="Every open gate is visible" description="Configuration alone cannot silently enable calls." action={<span className="statusBadge statusWarning"><span />{readiness.activationBlockers.length} open</span>} headingId="voice-blockers-heading" />
          <ol className="voiceBlockerList">{readiness.activationBlockers.map((blocker, index) => <li key={blocker}><span>{String(index + 1).padStart(2, "0")}</span><p>{blocker}</p></li>)}</ol>
        </section>
      </main>
    </DashboardShell>
  );
}
