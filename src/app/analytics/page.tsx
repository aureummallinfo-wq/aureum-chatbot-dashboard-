import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { getAnalyticsWorkspaceReadiness } from "@/lib/analytics/workspace";

export const dynamic = "force-dynamic";

const journeyStages = [
  { label: "Conversation started", state: "Available" },
  { label: "Lead registered", state: "Available" },
  { label: "Interest captured", state: "Available" },
  { label: "CRM delivered", state: "Available" },
] as const;

export default function AnalyticsPage() {
  const readiness = getAnalyticsWorkspaceReadiness();

  return (
    <DashboardShell active="analytics">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero analyticsHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Analytics</PageEyebrow>
            <h1>Understand how your chatbot performs.</h1>
            <p>Track conversations, leads, and channel usage across time.</p>
          </div>
          <div className="pageHeroActions"><span className="statusBadge statusGold"><span />Setup needed</span></div>
        </section>

        <section className="metricGrid" aria-label="Analytics metrics">
          <article className="metricCard"><span className="metricIcon metricIcon-gold"><Icon name="analytics" /></span><strong className="metricValue">3</strong><h2>Report windows</h2><p>7-day, 30-day, and 90-day views.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-emerald"><Icon name="globe" /></span><strong className="metricValue">{readiness.activeChannels.length} / 4</strong><h2>Active channels</h2><p>Website is live.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-blue"><Icon name="conversation" /></span><strong className="metricValue">4</strong><h2>Journey stages</h2><p>Start to CRM delivery.</p></article>
          <article className="metricCard"><span className="metricIcon metricIcon-violet"><Icon name="shield" /></span><strong className="metricValue">Aggregate</strong><h2>Privacy level</h2><p>No personal data in reports.</p></article>
        </section>

        <section className="dashboardSplit contentSection" aria-label="Journey funnel">
          <div className="surfacePanel">
            <SectionHeading eyebrow="Funnel" title="Conversation journey" description="Track prospects from first message to CRM." />
            <ol className="analyticsFunnel">
              {journeyStages.map((stage, index) => <li key={stage.label}><span>{String(index + 1).padStart(2, "0")}</span><div><strong>{stage.label}</strong></div><em className="statusBadge statusSuccess"><i />{stage.state}</em></li>)}
            </ol>
          </div>
          <aside className="contractPanel analyticsCostPanel">
            <div className="contractGlow" />
            <div className="contractHeader"><span className="panelIcon"><Icon name="analytics" /></span><span className="statusBadge statusOnDark"><span />Privacy-first</span></div>
            <p className="contractLabel">Reporting</p>
            <h2>Aggregate metrics only. No customer data exposed.</h2>
            <code>{readiness.analyticsVersion}</code>
            <dl className="detailList"><div><dt>Windows</dt><dd>7, 30, 90 days</dd></div><div><dt>Channels</dt><dd>{readiness.activeChannels.length} active</dd></div><div><dt>Personal data</dt><dd>Excluded</dd></div></dl>
          </aside>
        </section>

        <section className="contentSection" aria-labelledby="live-analytics-heading">
          <SectionHeading eyebrow="Live data" title="Analytics dashboard" description="Connect the database to see live metrics." action={<span className="statusBadge statusWarning"><span />Data locked</span>} headingId="live-analytics-heading" />
          <div className="analyticsLockedState"><span><Icon name="lock" size={24} /></span><div><h3>No live metrics yet</h3><p>Complete setup to view conversations, leads, and channel performance.</p></div></div>
        </section>
      </main>
    </DashboardShell>
  );
}
