import Link from "next/link";
import { DashboardShell, Icon, type IconName } from "@/components/dashboard-shell";
import { getWorkspace } from "@/lib/auth/workspace";
import { getDashboardOverview, type DashboardOverview } from "@/lib/dashboard/overview";

export const dynamic = "force-dynamic";

function formatCount(value: number | undefined) {
  return value === undefined ? "—" : new Intl.NumberFormat("en-PK").format(value);
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-PK", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  }).format(new Date(value));
}

function difyPresentation(overview: DashboardOverview | null) {
  if (!overview) return { label: "Unavailable", className: "statusDanger" };
  switch (overview.dify.state) {
    case "online": return { label: "Online", className: "statusSuccess" };
    case "offline": return { label: "Offline", className: "statusDanger" };
    case "unconfigured": return { label: "Setup needed", className: "statusWarning" };
    case "disabled": return { label: "Disabled", className: "statusNeutral" };
  }
}

export default async function Home() {
  const { workspaceId, workspace } = await getWorkspace();
  let overview: DashboardOverview | null = null;

  try {
    overview = await getDashboardOverview(workspaceId);
  } catch (error) {
    console.error("dashboard_overview_unavailable", {
      error: error instanceof Error ? error.name : "unknown",
    });
  }

  const metrics: Array<{
    label: string;
    value: string;
    note: string;
    icon: IconName;
    tone: string;
    href: string;
  }> = [
    {
      label: "Conversations",
      value: formatCount(overview?.conversations.last24Hours),
      note: "Last 24 hours",
      icon: "conversation",
      tone: "blue",
      href: "/conversations",
    },
    {
      label: "Active conversations",
      value: formatCount(overview?.conversations.active7Days),
      note: "Updated in the last 7 days",
      icon: "globe",
      tone: "emerald",
      href: "/conversations",
    },
    {
      label: "Messages",
      value: formatCount(overview?.conversations.messagesLast24Hours),
      note: "Website messages in 24 hours",
      icon: "conversation",
      tone: "violet",
      href: "/conversations",
    },
    {
      label: "Knowledge live",
      value: formatCount(overview?.knowledge.live),
      note: overview ? `${overview.knowledge.liveChunks} live chunks · ${overview.knowledge.unpublished} unpublished` : "Knowledge status unavailable",
      icon: "knowledge",
      tone: "gold",
      href: "/studio/knowledge",
    },
  ];

  const maximumTrend = Math.max(1, ...(overview?.conversations.trend.map((point) => point.count) ?? [0]));
  const dify = difyPresentation(overview);

  return (
    <DashboardShell active="overview">
      <main className="pageContent overviewPage" id="main-content" tabIndex={-1}>
        <section className="overviewHeader">
          <div>
            <div className="overviewHeaderMeta">
              <span className="liveIndicator"><span aria-hidden="true" />Live workspace</span>
              <span>Website channel</span>
            </div>
            <h1>{workspace.name} overview</h1>
            <p>Monitor customer activity, published knowledge, and the services powering your chatbot.</p>
          </div>
          <div className="overviewHeaderActions" aria-label="Quick actions">
            <Link className="button buttonSecondary" href="/studio/test-lab"><Icon name="test" size={16} />Test chatbot</Link>
            <Link className="button buttonSecondary" href="/studio/knowledge"><Icon name="document" size={16} />Add knowledge</Link>
            <Link className="button buttonPrimary" href="/settings/widget"><Icon name="globe" size={16} />Configure widget</Link>
          </div>
        </section>

        {!overview ? (
          <section className="overviewNotice overviewNoticeDanger" role="status">
            <span><Icon name="database" size={18} /></span>
            <div><strong>Workspace data is temporarily unavailable</strong><p>The dashboard is still usable. Try again after the database connection is restored.</p></div>
          </section>
        ) : null}

        <section aria-label="Workspace metrics" className="overviewMetricGrid">
          {metrics.map((metric) => (
            <Link className="overviewMetricCard" href={metric.href} key={metric.label}>
              <div className="overviewMetricTop">
                <span className={`metricIcon metricIcon-${metric.tone}`}><Icon name={metric.icon} size={19} /></span>
                <span className="metricSource">Live</span>
              </div>
              <strong>{metric.value}</strong>
              <div><h2>{metric.label}</h2><p>{metric.note}</p></div>
            </Link>
          ))}
        </section>

        <section className="overviewPrimaryGrid">
          <article className="saasPanel overviewTrendPanel">
            <header className="panelHeader">
              <div><span className="panelKicker">Activity</span><h2>Conversation trend</h2><p>New website conversations over the last seven days.</p></div>
              <Link href="/conversations">View conversations</Link>
            </header>
            {overview ? (
              <div
                aria-label={`Seven-day conversation trend. ${overview.conversations.trend.map((point) => `${point.label}: ${point.count}`).join(", ")}.`}
                className="trendChart"
                role="img"
              >
                {overview.conversations.trend.map((point) => (
                  <div className="trendColumn" key={point.date}>
                    <span className="trendValue">{point.count}</span>
                    <div className="trendTrack"><span className="trendBar" style={{ height: `${Math.max(4, (point.count / maximumTrend) * 100)}%` }} /></div>
                    <span className="trendLabel">{point.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="panelEmptyState"><Icon name="analytics" size={22} /><strong>No trend available</strong><span>Conversation activity will appear when the data source reconnects.</span></div>
            )}
          </article>

          <article className="saasPanel systemPanel">
            <header className="panelHeader"><div><span className="panelKicker">System</span><h2>Service health</h2><p>Current configuration and availability.</p></div></header>
            <div className="healthList">
              <div className="healthRow"><span className="healthIcon"><Icon name="globe" size={17} /></span><div><strong>Website widget</strong><small>Customer channel</small></div><span className="statusBadge statusSuccess"><span />Active</span></div>
              <div className="healthRow"><span className="healthIcon"><Icon name="agent" size={17} /></span><div><strong>Dify engine</strong><small>{overview?.dify.latencyMs ? `${overview.dify.latencyMs} ms check` : "Private AI engine"}</small></div><span className={`statusBadge ${dify.className}`}><span />{dify.label}</span></div>
              <div className="healthRow"><span className="healthIcon"><Icon name="knowledge" size={17} /></span><div><strong>Knowledge library</strong><small>{overview ? `${overview.knowledge.total} documents · ${overview.knowledge.unpublished} unpublished` : "Status unavailable"}</small></div><span className={`statusBadge ${overview?.knowledge.error ? "statusWarning" : overview?.knowledge.live ? "statusSuccess" : overview ? "statusWarning" : "statusNeutral"}`}><span />{overview?.knowledge.error ? "Attention" : overview?.knowledge.live ? "Live" : overview ? "No live sources" : "Unknown"}</span></div>
              <div className="healthRow"><span className="healthIcon"><Icon name="integration" size={17} /></span><div><strong>CRM analytics</strong><small>Workspace bridge required</small></div><span className="statusBadge statusWarning"><span />Not connected</span></div>
            </div>
          </article>
        </section>

        <section className="overviewSecondaryGrid">
          <article className="saasPanel recentPanel">
            <header className="panelHeader">
              <div><span className="panelKicker">Inbox</span><h2>Recent conversations</h2><p>Latest activity from the website widget.</p></div>
              <Link href="/conversations">Open inbox</Link>
            </header>
            {overview?.conversations.recent.length ? (
              <div className="recentConversationList">
                {overview.conversations.recent.map((conversation) => (
                  <Link className="recentConversationRow" href="/conversations" key={conversation.id}>
                    <span className="visitorAvatar" aria-hidden="true">V</span>
                    <div className="recentConversationBody">
                      <div><strong>Visitor {conversation.visitorId.slice(0, 8)}</strong><time dateTime={conversation.updatedAt}>{formatTimestamp(conversation.updatedAt)}</time></div>
                      <p>{conversation.lastMessage || "Conversation started"}</p>
                    </div>
                    <span className="messageCount">{conversation.messageCount} msgs</span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="panelEmptyState compact"><Icon name="conversation" size={22} /><strong>No conversations yet</strong><span>New widget conversations will appear here automatically.</span></div>
            )}
          </article>

          <article className="saasPanel quickActionPanel">
            <header className="panelHeader"><div><span className="panelKicker">Actions</span><h2>Manage your chatbot</h2><p>Jump directly into the most common tasks.</p></div></header>
            <div className="quickActionList">
              <Link href="/conversations"><span><Icon name="conversation" size={18} /></span><div><strong>Review conversations</strong><small>Inspect recent AI replies</small></div></Link>
              <Link href="/studio/knowledge"><span><Icon name="knowledge" size={18} /></span><div><strong>Manage knowledge</strong><small>Review and publish documents</small></div></Link>
              <Link href="/studio/test-lab"><span><Icon name="test" size={18} /></span><div><strong>Run a chatbot test</strong><small>Validate answers and evidence</small></div></Link>
              <Link href="/settings/widget"><span><Icon name="globe" size={18} /></span><div><strong>Customize widget</strong><small>Update appearance and content</small></div></Link>
            </div>
          </article>
        </section>

        <footer className="overviewDataFooter">
          <span>Source: Website widget workspace</span>
          <span>{overview ? `Updated ${formatTimestamp(overview.generatedAt)}` : "Live data unavailable"}</span>
        </footer>
      </main>
    </DashboardShell>
  );
}
