"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import styles from "./analytics.module.css";

type WindowDays = 7 | 30 | 90;
type DailyPoint = {
  date: string;
  conversationsStarted: number;
  visitorMessages: number;
  assistantReplies: number;
};
type AnalyticsReport = {
  window: { days: WindowDays; from: string; to: string; timeZone: "UTC" };
  generatedAt: string;
  summary: {
    conversationsStarted: number;
    visitorMessages: number;
    assistantReplies: number;
    engagedStarted: number;
    answeredStarted: number;
  };
  trend: DailyPoint[];
  coverage: { channel: "website"; lead: "unavailable"; crm: "unavailable"; cost: "unavailable" };
};
type ChartPoint = { start: string; end: string; count: number };

const WINDOWS: WindowDays[] = [7, 30, 90];
const number = new Intl.NumberFormat("en-PK");

function formatDate(value: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  const date = new Date(value.length === 10 ? `${value}T00:00:00.000Z` : value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-PK", { ...options, timeZone: "UTC" }).format(date);
}

function isReport(value: unknown): value is AnalyticsReport {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (!candidate.summary || typeof candidate.summary !== "object" || !Array.isArray(candidate.trend)) return false;
  const summary = candidate.summary as Record<string, unknown>;
  return ["conversationsStarted", "visitorMessages", "assistantReplies", "engagedStarted", "answeredStarted"]
    .every((key) => typeof summary[key] === "number")
    && candidate.window !== null
    && typeof candidate.window === "object"
    && (candidate.window as Record<string, unknown>).timeZone === "UTC"
    && candidate.coverage !== null
    && typeof candidate.coverage === "object";
}

function groupTrend(points: DailyPoint[], windowDays: WindowDays): ChartPoint[] {
  const step = windowDays === 7 ? 1 : 7;
  const grouped: ChartPoint[] = [];
  for (let i = 0; i < points.length; i += step) {
    const slice = points.slice(i, i + step);
    grouped.push({
      start: slice[0].date,
      end: slice[slice.length - 1].date,
      count: slice.reduce((sum, point) => sum + point.conversationsStarted, 0),
    });
  }
  return grouped;
}

function downloadCsv(report: AnalyticsReport) {
  const rows = [
    "date_utc,conversations_started,visitor_messages,assistant_replies",
    ...report.trend.map((point) =>
      [point.date, point.conversationsStarted, point.visitorMessages, point.assistantReplies].join(",")
    ),
  ];
  const url = URL.createObjectURL(new Blob([rows.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `aureum-website-analytics-${report.window.days}d.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function AnalyticsDashboard() {
  const [windowDays, setWindowDays] = useState<WindowDays>(30);
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/dashboard/analytics?windowDays=${windowDays}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const message = body && typeof body === "object" && "error" in body && typeof body.error === "string"
            ? body.error
            : "Analytics could not be loaded.";
          throw new Error(message);
        }
        if (!isReport(body)) throw new Error("Analytics returned an incomplete response.");
        if (!controller.signal.aborted) {
          setReport(body);
          setError(null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setReport(null);
          setError(cause instanceof Error ? cause.message : "Analytics could not be loaded.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [windowDays, revision]);

  function selectWindow(days: WindowDays) {
    if (days === windowDays) return;
    setWindowDays(days);
    setReport(null);
    setLoading(true);
    setError(null);
  }

  function refresh() {
    setLoading(true);
    setError(null);
    setRevision((value) => value + 1);
  }

  const summary = report?.summary;
  const chart = report ? groupTrend(report.trend, report.window.days) : [];
  const maximum = Math.max(0, ...chart.map((point) => point.count));
  const hasActivity = Boolean(summary?.conversationsStarted);
  const kpis = [
    { label: "Conversations started", value: summary?.conversationsStarted, note: "Website widget sessions", icon: "conversation" as const },
    { label: "Visitor messages", value: summary?.visitorMessages, note: "Questions sent by visitors", icon: "users" as const },
    { label: "AI replies", value: summary?.assistantReplies, note: "Widget assistant messages", icon: "agent" as const },
    { label: "Engaged conversations", value: summary?.engagedStarted, note: "With a visitor message", icon: "globe" as const },
    { label: "Answered conversations", value: summary?.answeredStarted, note: "With an AI reply", icon: "check" as const },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <PageEyebrow>Analytics</PageEyebrow>
          <h1>Website chatbot analytics</h1>
          <p>Measure customer conversation activity and response volume from your workspace’s website widget.</p>
        </div>
        <Link className="button buttonSecondary" href="/conversations">Open conversations <Icon name="arrow" size={15} /></Link>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.range} role="group" aria-label="Reporting window">
          {WINDOWS.map((days) => (
            <button type="button" key={days} aria-pressed={windowDays === days} className={windowDays === days ? styles.rangeActive : undefined} onClick={() => selectWindow(days)}>
              {days} days
            </button>
          ))}
        </div>
        <div className={styles.toolbarActions}>
          <span className={styles.sourcePill}><Icon name="globe" size={15} /> Website widget · UTC</span>
          <button className={styles.secondaryAction} type="button" onClick={refresh} disabled={loading}><Icon name="analytics" size={15} /> Refresh</button>
          <button className={styles.secondaryAction} type="button" onClick={() => report && downloadCsv(report)} disabled={!report || loading}><Icon name="document" size={15} /> Export CSV</button>
        </div>
      </div>

      {error && (
        <div className={styles.errorBanner} role="alert">
          <span><Icon name="database" size={19} /></span>
          <div><strong>Analytics unavailable</strong><p>{error}</p></div>
          <button type="button" onClick={refresh}>Retry</button>
        </div>
      )}

      <section className={styles.kpiGrid} aria-label="Website analytics metrics" aria-busy={loading}>
        {kpis.map((metric) => (
          <article className={styles.kpi} key={metric.label}>
            <div className={styles.kpiTop}><span className={styles.kpiIcon}><Icon name={metric.icon} size={18} /></span><span className={styles.kpiSource}>Website</span></div>
            <strong className={loading ? styles.skeletonValue : undefined}>{loading ? "—" : metric.value === undefined ? "—" : number.format(metric.value)}</strong>
            <h2>{metric.label}</h2>
            <p>{metric.note}</p>
          </article>
        ))}
      </section>

      <div className={styles.contentGrid}>
        <section className={styles.trendPanel} aria-labelledby="trend-heading">
          <div className={styles.panelHeader}>
            <div><span className={styles.eyebrow}>Activity</span><h2 id="trend-heading">Conversation trend</h2><p>{report ? `${formatDate(report.window.from)}–${formatDate(report.window.to)} · ${report.window.days} UTC calendar days (today partial)` : "New conversations in the selected window"}</p></div>
            <span className={styles.chartLegend}><span /> Conversations started</span>
          </div>
          {loading ? (
            <div className={styles.panelState} role="status"><span className={styles.loader} /> Loading activity…</div>
          ) : !report ? (
            <div className={styles.panelState}>Trend unavailable while data is disconnected.</div>
          ) : !hasActivity ? (
            <div className={styles.panelState}><Icon name="analytics" size={23} /><strong>No conversations in this window</strong><span>Try another range or check back after visitors use the widget.</span></div>
          ) : (
            <div className={styles.chart} role="img" aria-label={`Conversation trend in UTC: ${chart.map((point) => `${point.start} to ${point.end}: ${point.count}`).join("; ")}`}>
              <div className={styles.axis} aria-hidden="true"><span>{number.format(maximum)}</span><span>{number.format(Math.round(maximum / 2))}</span><span>0</span></div>
              <div className={styles.plot}>
                <div className={styles.gridlines} aria-hidden="true"><span /><span /><span /></div>
                <div className={styles.bars} aria-hidden="true">
                  {chart.map((point, index) => {
                    const label = point.start === point.end ? formatDate(point.start) : `${formatDate(point.start)}–${formatDate(point.end)}`;
                    const showLabel = chart.length <= 7 || index === 0 || index === chart.length - 1 || index % 3 === 0;
                    return (
                      <div className={styles.barColumn} key={point.start} title={`${label}: ${number.format(point.count)} conversations`}>
                        <div className={styles.barTrack}>
                          <span className={styles.bar} style={{ height: `${(point.count / maximum) * 100}%` }} />
                        </div>
                        <span className={styles.barLabel}>{showLabel ? formatDate(point.start) : ""}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          <div className={styles.panelFooter}>
            <span>{report ? `Updated ${formatDate(report.generatedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} UTC` : "Source: website widget"}</span>
            <span>{windowDays === 7 ? "Daily bars" : "Grouped by up to seven days"}</span>
          </div>
        </section>

        <section className={styles.funnelPanel} aria-labelledby="funnel-heading">
          <div className={styles.panelHeader}><div><span className={styles.eyebrow}>Engagement</span><h2 id="funnel-heading">Conversation cohorts</h2><p>Independent views of website conversations started in this window.</p></div></div>
          {loading ? <div className={styles.panelState} role="status"><span className={styles.loader} /> Loading cohorts…</div>
            : !report ? <div className={styles.panelState}>Cohorts unavailable while data is disconnected.</div>
              : (
                <ul className={styles.funnelList}>
                  {[
                    { label: "Started", value: summary?.conversationsStarted ?? 0, note: "Widget session created", icon: "conversation" as const },
                    { label: "With visitor message", value: summary?.engagedStarted ?? 0, note: "At least one visitor message", icon: "users" as const },
                    { label: "With AI reply", value: summary?.answeredStarted ?? 0, note: "At least one assistant reply", icon: "agent" as const },
                  ].map((step) => {
                    const ratio = summary?.conversationsStarted ? Math.round((step.value / summary.conversationsStarted) * 100) : null;
                    return (
                      <li key={step.label}>
                        <span className={styles.stageNumber}><Icon name={step.icon} size={16} /></span>
                        <div className={styles.stageBody}>
                          <div><strong>{step.label}</strong><span>{step.note}</span><b>{number.format(step.value)}</b></div>
                          <div className={styles.stageTrack}><span style={{ width: `${ratio ?? 0}%` }} /></div>
                        </div>
                        <span className={styles.stageShare}>{ratio === null ? "—" : `${ratio}%`}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
          <div className={styles.funnelFooter}>Shares are relative to conversations started; cohorts can overlap. Lead and CRM outcomes are unavailable.</div>
        </section>
      </div>

      <section className={styles.coveragePanel} aria-label="Reporting coverage">
        <div><span className={styles.eyebrow}>Coverage</span><h2>What this report includes</h2><p>Aggregate website widget activity; no message text, contact details, or visitor identifiers.</p></div>
        <div className={styles.coverageItems}>
          <span><Icon name="check" size={15} /> Website conversations</span>
          <span className={styles.unavailable}>Lead outcome unavailable</span>
          <span className={styles.unavailable}>CRM delivery unavailable</span>
          <span className={styles.unavailable}>AI cost unavailable</span>
        </div>
      </section>

      {report && (
        <details className={styles.tablePanel}>
          <summary>View daily data <span>{report.trend.length} UTC days</span><Icon name="arrow" size={16} /></summary>
          <div className={styles.tableScroll}>
            <table>
              <caption>Daily website widget aggregates for the selected reporting window, in UTC</caption>
              <thead><tr><th scope="col">Date (UTC)</th><th scope="col">Conversations</th><th scope="col">Visitor messages</th><th scope="col">AI replies</th></tr></thead>
              <tbody>{report.trend.map((point) => (
                <tr key={point.date}><th scope="row">{formatDate(point.date, { day: "numeric", month: "short", year: "numeric" })}</th><td>{number.format(point.conversationsStarted)}</td><td>{number.format(point.visitorMessages)}</td><td>{number.format(point.assistantReplies)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
