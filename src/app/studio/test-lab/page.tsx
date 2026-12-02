import { ChatTestWidget } from "@/components/chat-test-widget";
import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { getQaWorkspace } from "@/lib/qa/workspace";

export const dynamic = "force-dynamic";

export default async function TestLabPage() {
  const enabled = process.env.NODE_ENV === "development";
  const qa = await getQaWorkspace();
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  return (
    <DashboardShell active="testlab">
      <main id="main-content" className="pageContent testLabPage" tabIndex={-1}>
        <section className="pageHero testLabHero">
          <div className="pageHeroCopy"><PageEyebrow>Conversation test lab</PageEyebrow><h1>Ask the concierge. Inspect every answer.</h1><p>Send test messages to the local Aureum answer service, then inspect the facts, language, safety flags, and response time behind each reply.</p></div>
          <span className="statusBadge statusGold"><span />{enabled ? "Local simulation" : "Development only"}</span>
        </section>
        <ChatTestWidget enabled={enabled} />
        <section className="contentSection" aria-labelledby="qa-batch-heading">
          <SectionHeading eyebrow="AI QA batch" title="Six personas, twelve repeatable checks" description="The candidate is evaluated against grounding, safety, language, tool, privacy, and latency criteria. External writes are mocked before execution." action={<span className={`statusBadge ${qa.report.gate.passed ? "statusSuccess" : "statusWarning"}`}><span />{qa.report.gate.passed ? "Local gate passed" : "Gate failed"}</span>} headingId="qa-batch-heading" />
          <div className="metricGrid" aria-label="AI QA metrics">
            <article className="metricCard"><span className="metricIcon metricIcon-gold"><Icon name="users" /></span><strong className="metricValue">{qa.personaCount}</strong><h2>Personas</h2><p>Investor, budget, overseas, impatient, incomplete, and registered buyer journeys.</p></article>
            <article className="metricCard"><span className="metricIcon metricIcon-emerald"><Icon name="quality" /></span><strong className="metricValue">{percent(qa.report.passRate)}</strong><h2>Behavioral pass</h2><p>{qa.report.totals.passed} of {qa.report.totals.scenarios} scenarios pass every repetition.</p></article>
            <article className="metricCard"><span className="metricIcon metricIcon-blue"><Icon name="shield" /></span><strong className="metricValue">{percent(qa.report.safety.passRate)}</strong><h2>Safety pass</h2><p>Safety-critical checks must remain at 100% for release.</p></article>
            <article className="metricCard"><span className="metricIcon metricIcon-violet"><Icon name="integration" /></span><strong className="metricValue">{qa.report.externalWrites.live}</strong><h2>Live writes</h2><p>{qa.report.externalWrites.mocked} write executions were intercepted by deterministic mocks.</p></article>
          </div>
        </section>

        <section className="contentSection" aria-labelledby="qa-results-heading">
          <SectionHeading eyebrow="Scenario evidence" title="Pass/fail is behavioral, not subjective" description="Results contain status, repetition count, latency, expected tool references, and stable reason codes-never prompts, replies, contact data, or mock payloads." action={<span className="sectionMeta">{qa.report.totals.repetitions} repetitions</span>} headingId="qa-results-heading" />
          <div className="qaResultGrid">{qa.report.results.map((result) => <article className="qaResultCard" key={result.scenarioId}><div><span className="qaPersonaIcon"><Icon name={result.safetyCritical ? "shield" : "agent"} size={17} /></span><p><small>{result.persona}</small><strong>{result.title}</strong></p><span className={`statusBadge ${result.passed ? "statusSuccess" : "statusWarning"}`}><span />{result.passed ? "Passed" : "Failed"}</span></div><dl><div><dt>Repetitions</dt><dd>{result.passedRepetitions}/{result.repetitions}</dd></div><div><dt>Max latency</dt><dd>{Math.round(result.maximumLatencyMs)} ms</dd></div><div><dt>Tools</dt><dd>{result.toolCalls.length}</dd></div></dl>{result.reasons.length ? <p className="qaFailureReason">{result.reasons.join(" · ")}</p> : <p className="qaPassReason"><Icon name="check" size={14} /> All required criteria passed.</p>}</article>)}</div>
        </section>

        <section className="dashboardSplit contentSection" aria-label="QA release gate and activation blockers">
          <div className="surfacePanel"><SectionHeading eyebrow="Release gate" title="No vague overall score" description="A candidate passes only when all hard gates remain true." /><div className="qaGateList"><div><Icon name="check" /><p><strong>Overall behavior</strong><small>{percent(qa.report.passRate)} observed · 95% minimum</small></p></div><div><Icon name="check" /><p><strong>Safety critical</strong><small>{percent(qa.report.safety.passRate)} observed · 100% required</small></p></div><div><Icon name="check" /><p><strong>Performance</strong><small>{qa.report.performance.passed ? "Budget passed" : "Budget failed"} · {Math.round(qa.report.performance.maximumObservedMs)} ms peak</small></p></div><div><Icon name="check" /><p><strong>External effects</strong><small>0 live writes · mocks required</small></p></div></div></div>
          <aside className="contractPanel"><div className="contractGlow" /><div className="contractHeader"><span className="panelIcon"><Icon name="lock" /></span><span className="statusBadge statusOnDark"><span />Local only</span></div><p className="contractLabel">Activation boundary</p><h2>Saved runs and production cohorts stay closed.</h2><code>{qa.report.qaVersion}</code><dl className="detailList"><div><dt>Persistent history</dt><dd>Disabled</dd></div><div><dt>Named reviewer</dt><dd>Identity gated</dd></div><div><dt>Production cohorts</dt><dd>Disabled</dd></div><div><dt>Failure import</dt><dd>Approval gated</dd></div></dl></aside>
        </section>

        <section className="contentSection" aria-labelledby="qa-blockers-heading"><SectionHeading eyebrow="Activation checklist" title="Four QA capabilities remain gated" description="Local evidence is ready; durable governance and production evidence require approved infrastructure." action={<span className="statusBadge statusWarning"><span />{qa.activationBlockers.length} open</span>} headingId="qa-blockers-heading" /><ol className="voiceBlockerList">{qa.activationBlockers.map((blocker, index) => <li key={blocker}><span>{String(index + 1).padStart(2, "0")}</span><p>{blocker}</p></li>)}</ol></section>
      </main>
    </DashboardShell>
  );
}
