import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { getDifyEngineStatus } from "@/lib/dify/status";

export const dynamic = "force-dynamic";

const architecture = [
  { index: "01", title: "Aureum customer", description: "Uses only the Aureum website, widget, and branded operating portal." },
  { index: "02", title: "Aureum interface", description: "Owns identity, roles, consent, lead intake, and the complete visual experience." },
  { index: "03", title: "Policy gateway", description: "Keeps credentials server-side and validates every request and response." },
  { index: "04", title: "Private AI engine", description: "Runs orchestration, workflows, and retrieval on an internal loopback service." },
  { index: "05", title: "CRM and evidence", description: "Retains customer records, release approvals, audit history, and delivery state." },
] as const;

const safeguards = [
  {
    title: "No browser secrets",
    description: "Application and knowledge API keys remain in the Aureum server environment and never enter React props, storage, or client JavaScript.",
    icon: "lock" as const,
    metric: "Server boundary",
  },
  {
    title: "One private workspace",
    description: "The local engine is constrained to a single internal Aureum workspace with no customer tenant exposure.",
    icon: "users" as const,
    metric: "Single tenant",
  },
  {
    title: "Governed output",
    description: "Aureum remains authoritative for approved facts, consent, CRM delivery, policy checks, and production releases.",
    icon: "shield" as const,
    metric: "Fail closed",
  },
] as const;

const statusPresentation = {
  online: { label: "Engine ready", badge: "statusSuccess", detail: "The authenticated application service passed its readiness check." },
  offline: { label: "Engine not ready", badge: "statusWarning", detail: "Configuration exists, but the authenticated application service is not ready." },
  unconfigured: { label: "Setup required", badge: "statusWarning", detail: "Enable the engine and configure both its private endpoint and application credential." },
  disabled: { label: "Activation gated", badge: "statusGold", detail: "The integration remains safely disabled until provisioning is complete." },
} as const;

export default async function EnginePage() {
  const status = await getDifyEngineStatus();
  const presentation = statusPresentation[status.state];
  const checkedTime = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Karachi",
    timeZoneName: "short",
  }).format(new Date(status.checkedAt));

  return (
    <DashboardShell active="studio">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Private orchestration layer</PageEyebrow>
            <h1>Aureum intelligence, delivered through one trusted brand.</h1>
            <p>
              Customers see the premium Aureum experience. A private engine handles workflows and retrieval behind a server-side policy gateway.
            </p>
          </div>
          <div className="pageHeroActions">
            <span className={`statusBadge ${presentation.badge}`}><span />{presentation.label}</span>
          </div>
        </section>

        <section className="securityBanner" aria-labelledby="white-label-boundary-heading">
          <span className="securityBannerIcon"><Icon name="shield" size={21} /></span>
          <div>
            <p>White-label boundary</p>
            <h2 id="white-label-boundary-heading">Aureum owns the public experience; the Dify console stays private and unchanged.</h2>
            <span>Only supported service APIs cross this boundary. The upstream console remains an internal administration tool with its required branding intact.</span>
          </div>
          <span className="statusBadge statusSuccess"><span />Compliant design</span>
        </section>

        <section className="readinessStrip" aria-label="Engine architecture summary">
          <article className="readinessItem"><span><Icon name="globe" /></span><div><small>Public surface</small><strong>Aureum :3000</strong></div></article>
          <article className="readinessItem"><span><Icon name="database" /></span><div><small>Private engine</small><strong>Loopback :3100</strong></div></article>
          <article className="readinessItem"><span><Icon name="users" /></span><div><small>Workspace model</small><strong>Single Aureum</strong></div></article>
          <article className="readinessItem"><span><Icon name="lock" /></span><div><small>Credentials</small><strong>Server-held</strong></div></article>
          <article className="readinessItem"><span><Icon name="shield" /></span><div><small>Release posture</small><strong>Fail closed</strong></div></article>
        </section>

        <section className="dashboardSplit contentSection" aria-label="Engine runtime status">
          <div className="surfacePanel">
            <SectionHeading
              eyebrow="Runtime status"
              title="Private engine readiness"
              description={presentation.detail}
              action={<span className={`statusBadge ${presentation.badge}`}><span />{presentation.label}</span>}
            />
            <div className="channelList">
              <div className="channelRow">
                <div className="channelIdentity"><span className="channelIcon"><Icon name="database" /></span><div><h3>Engine endpoint</h3><p>{status.endpoint}</p></div></div>
                <span className={`statusBadge ${status.reachable ? "statusSuccess" : "statusNeutral"}`}><span />{status.reachable ? "Authenticated" : "Not ready"}</span>
              </div>
              <div className="channelRow">
                <div className="channelIdentity"><span className="channelIcon"><Icon name="integration" /></span><div><h3>Server gateway</h3><p>Bearer credentials are injected only after Aureum authorization.</p></div></div>
                <span className="statusBadge statusSuccess"><span />Protected</span>
              </div>
              <div className="channelRow">
                <div className="channelIdentity"><span className="channelIcon"><Icon name="globe" /></span><div><h3>Customer surface</h3><p>Aureum dashboard, website widget, and approved channel experiences.</p></div></div>
                <span className="statusBadge statusInfo"><span />Aureum only</span>
              </div>
              <div className="channelRow">
                <div className="channelIdentity"><span className="channelIcon"><Icon name="audit" /></span><div><h3>Last server check</h3><p>{checkedTime}</p></div></div>
                <span className="statusBadge statusNeutral"><span />No secrets</span>
              </div>
            </div>
          </div>

          <aside className="contractPanel">
            <div className="contractGlow" />
            <div className="contractHeader"><span className="panelIcon"><Icon name="shield" /></span><span className="statusBadge statusOnDark"><span />Boundary enforced</span></div>
            <p className="contractLabel">White-label contract</p>
            <h2>Distinct Aureum interface. Private orchestration underneath.</h2>
            <code>Aureum UI -&gt; server gateway -&gt; private engine</code>
            <dl className="detailList">
              <div><dt>Customer-facing brand</dt><dd>Aureum</dd></div>
              <div><dt>Engine access</dt><dd>Server to server</dd></div>
              <div><dt>Console exposure</dt><dd>Internal only</dd></div>
              <div><dt>Workspace scope</dt><dd>One workspace</dd></div>
              <div><dt>Customer identity</dt><dd>Aureum controlled</dd></div>
            </dl>
          </aside>
        </section>

        <section className="contentSection" aria-labelledby="engine-topology-heading">
          <SectionHeading eyebrow="Request path" title="Five controlled boundaries" description="Every request stays inside the Aureum governance chain from customer intent to operational evidence." headingId="engine-topology-heading" />
          <div className="architectureRail">
            {architecture.map((step) => (
              <article className="architectureStep" key={step.index}>
                <span className="architectureIndex">{step.index}</span>
                <div className="architectureLine"><span /></div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="contentSection" aria-labelledby="engine-safeguards-heading">
          <SectionHeading eyebrow="Operating safeguards" title="White-label without weakening control" description="The visual brand changes at the Aureum layer; security, licensing, and governance boundaries remain explicit." action={<span className="sectionMeta">3 permanent controls</span>} headingId="engine-safeguards-heading" />
          <div className="moduleGrid">
            {safeguards.map((item) => (
              <article className="moduleCard" key={item.title}>
                <div className="moduleCardTop"><span className="moduleIcon"><Icon name={item.icon} size={21} /></span><span className="statusBadge statusSuccess"><span />Enforced</span></div>
                <div><h3>{item.title}</h3><p>{item.description}</p></div>
                <div className="moduleCardFooter"><span>{item.metric}</span><span className="moduleArrow"><Icon name="check" size={16} /></span></div>
              </article>
            ))}
          </div>
        </section>
      </main>
    </DashboardShell>
  );
}
