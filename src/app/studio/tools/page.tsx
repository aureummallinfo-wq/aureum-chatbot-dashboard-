import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { getToolWorkspace } from "@/lib/tools/workspace";

export const dynamic = "force-dynamic";

const phases = [
  { key: "pre_session", title: "Pre-session", description: "Validate context, consent, and contact state before the first answer." },
  { key: "in_session", title: "In-session", description: "Run approved retrieval and narrowly scoped actions whose result is needed immediately." },
  { key: "post_session", title: "Post-session", description: "Extract outcomes and stage idempotent CRM, callback, and analytics events." },
] as const;

const workflow = [
  ["01", "Context and contact", "Independent pre-session reads can run in parallel."],
  ["02", "Conversation actions", "Only approved in-session tools can influence the active turn."],
  ["03", "Structured outcome", "Allowlisted fields become the sole synchronization input."],
  ["04", "Outbox writes", "Idempotent post-session writes are staged and reconciled."],
] as const;

export default function ToolRegistryPage() {
  const workspace = getToolWorkspace();
  return (
    <DashboardShell active="studio">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero">
          <div className="pageHeroCopy"><PageEyebrow>Tool Registry and Workflows</PageEyebrow><h1>Give every agent action a typed, bounded, auditable contract.</h1><p>Compose pre-, in-, and post-session work as a dependency graph with allowlisted output, explicit consent, idempotent writes, and test-only execution until integrations are approved.</p></div>
          <div className="pageHeroActions"><span className="statusBadge statusGold"><span />Test mode only</span></div>
        </section>

        <section className="securityBanner" aria-labelledby="tool-boundary-heading">
          <span className="securityBannerIcon"><Icon name="lock" size={21} /></span>
          <div><p>Execution boundary</p><h2 id="tool-boundary-heading">No external CRM, inventory, sales, or analytics write can run from this workspace.</h2><span>Catalog inspection is read-only. Test workflows reject every unmocked external write before the first node executes.</span></div>
          <span className="statusBadge statusSuccess"><span />Live writes off</span>
        </section>

        <section className="metricGrid" aria-label="Tool registry metrics">
          <article className="metricCard"><span className="metricIcon metricIcon-gold"><Icon name="integration" /></span><strong className="metricValue">{workspace.counts.total}</strong><h2>Versioned tools</h2><p>Each contract owns typed fields, execution policy, and output allowlist.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-blue"><Icon name="database" /></span><strong className="metricValue">{workspace.counts.reads}</strong><h2>Read tools</h2><p>Context and approved source checks cannot mutate external state.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-violet"><Icon name="audit" /></span><strong className="metricValue">{workspace.counts.writes}</strong><h2>Write tools</h2><p>Every write requires idempotency and an explicit permission boundary.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-emerald"><Icon name="shield" /></span><strong className="metricValue">0</strong><h2>Live integrations</h2><p>Server secret references and non-production evidence remain activation gates.</p></article>
        </section>

        <section className="contentSection" aria-labelledby="workflow-phases-heading">
          <SectionHeading eyebrow="Workflow phases" title="Parallel when independent, sequential when required" description="The validator rejects unknown tools, phase inversion, missing dependencies, cycles, undeclared inputs, and non-idempotent writes." action={<span className="sectionMeta">DAG validated</span>} headingId="workflow-phases-heading" />
          <div className="toolPhaseGrid">{phases.map((phase, index) => <article className="moduleCard" key={phase.key}><div className="moduleCardTop"><span className="moduleIcon"><Icon name={index === 1 ? "play" : "flow"} /></span><span className="statusBadge statusInfo"><span />{workspace.counts[phase.key === "pre_session" ? "preSession" : phase.key === "in_session" ? "inSession" : "postSession"]} tools</span></div><div><h3>{phase.title}</h3><p>{phase.description}</p></div><div className="moduleCardFooter"><span>{phase.key.replaceAll("_", " ")}</span><Icon name="check" size={15} /></div></article>)}</div>
        </section>

        <section className="contentSection" aria-labelledby="tool-catalog-heading">
          <SectionHeading eyebrow="Typed catalog" title="Seven narrow capabilities" description="Only allowlisted output fields can leave a handler; actual secret references never enter this metadata." action={<span className="statusBadge statusWarning"><span />{workspace.counts.integrationRequired} integrations gated</span>} headingId="tool-catalog-heading" />
          <div className="tableShell"><table className="dataTable" aria-label="Tool registry"><thead><tr><th scope="col">Tool</th><th scope="col">Phase</th><th scope="col">Effect</th><th scope="col">Execution policy</th><th scope="col" className="alignRight">State</th></tr></thead><tbody>{workspace.tools.map((tool) => <tr key={tool.ref}><td><strong>{tool.displayName}</strong><small className="tableSubtext">{tool.ref}</small></td><td>{tool.allowedPhases.map((phase) => phase.replaceAll("_", " ")).join(" / ")}</td><td><span className={`statusBadge ${tool.effect === "write" ? "statusWarning" : "statusInfo"}`}><span />{tool.effect}</span></td><td><strong>{tool.timeoutMs / 1_000}s</strong><small className="tableSubtext">{tool.retry.maxAttempts} attempts · {tool.concurrencyLimit} concurrent</small></td><td className="alignRight"><span className={`statusBadge ${tool.activation === "local_ready" ? "statusSuccess" : "statusNeutral"}`}><span />{tool.activation === "local_ready" ? "Local ready" : "Gated"}</span></td></tr>)}</tbody></table></div>
        </section>

        <section className="dashboardSplit contentSection" aria-label="Workflow trace and controls">
          <div className="surfacePanel"><SectionHeading eyebrow="Reference workflow" title="One trace, four bounded stages" description="Receipts expose status, attempts, latency, filtered output, and error code-never credentials." /><ol className="toolWorkflowList">{workflow.map(([number, title, detail]) => <li key={number}><span>{number}</span><p><strong>{title}</strong><small>{detail}</small></p></li>)}</ol></div>
          <aside className="contractPanel"><div className="contractGlow" /><div className="contractHeader"><span className="panelIcon"><Icon name="shield" /></span><span className="statusBadge statusOnDark"><span />Fail closed</span></div><p className="contractLabel">Registry contract</p><h2>Simulation cannot become production by accident.</h2><code>{workspace.registryVersion}</code><dl className="detailList"><div><dt>Execution mode</dt><dd>Test only</dd></div><div><dt>Unmocked write</dt><dd>Rejected</dd></div><div><dt>Write idempotency</dt><dd>Required</dd></div><div><dt>Raw secrets</dt><dd>Never exposed</dd></div><div><dt>Live takeover</dt><dd>Not supported</dd></div></dl></aside>
        </section>

        <section className="contentSection" aria-labelledby="tool-blockers-heading"><SectionHeading eyebrow="Activation checklist" title="Four gates remain explicit" description="The registry is code-ready; external execution stays closed until identity, secrets, adapter evidence, and approval are complete." action={<span className="statusBadge statusWarning"><span />{workspace.activationBlockers.length} open</span>} headingId="tool-blockers-heading" /><ol className="voiceBlockerList">{workspace.activationBlockers.map((blocker, index) => <li key={blocker}><span>{String(index + 1).padStart(2, "0")}</span><p>{blocker}</p></li>)}</ol></section>
      </main>
    </DashboardShell>
  );
}

