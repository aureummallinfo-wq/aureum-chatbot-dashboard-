"use client";

import { useEffect, useState } from "react";
import { Icon, SectionHeading } from "@/components/dashboard-primitives";
import { DashboardSkeleton } from "@/components/skeleton";
import { Sparkline } from "@/components/sparkline";

type AnalyticsData = {
  conversations: { total: number; last_7d: number; last_30d: number; active: number };
  messages: { total: number; user_messages: number; assistant_messages: number };
  knowledge: { documents: number; chunks: number };
  recentActivity: { action: string; count: number }[];
  dailyTrend: number[];
  avgTurnsPerConversation: number;
};

const ACTION_LABELS: Record<string, string> = {
  "team.invitation.issued": "Invitations sent",
  "team.invitation.accepted": "Invitations accepted",
  "team.invitation.revoked": "Invitations revoked",
  "team.member.role_changed": "Role changes",
  "team.member.removed": "Members removed",
  "widget.settings.updated": "Widget updates",
  "widget.prompt.updated": "Prompt updates",
  "knowledge.document.ready": "Documents uploaded",
  "knowledge.document.deleted": "Documents deleted",
  "api_key.created": "API keys created",
  "api_key.revoked": "API keys revoked",
};

export function AnalyticsDashboard() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch("/api/dashboard/analytics", { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load");
        const next = await response.json() as AnalyticsData;
        if (!cancelled) {
          setData(next);
          setError("");
          setLastUpdated(new Date());
        }
      } catch {
        if (!cancelled) setError("Could not load analytics data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => { void load(); }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (loading) {
    return <section className="contentSection"><DashboardSkeleton cards={6} /></section>;
  }

  if (error || !data) {
    return (
      <section className="contentSection">
        <div className="analyticsLockedState">
          <span><Icon name="lock" size={24} /></span>
          <div><h3>Analytics unavailable</h3><p>{error || "Could not load data."}</p></div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="metricGrid" aria-label="Analytics metrics">
        <article className="metricCard">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <span className="metricIcon metricIcon-gold"><Icon name="conversation" /></span>
            {data.dailyTrend.length > 1 && <Sparkline data={data.dailyTrend} color="var(--gold-bright)" />}
          </div>
          <strong className="metricValue">{data.conversations.total}</strong>
          <h2>Total conversations</h2>
          <p>{data.conversations.active} active now</p>
        </article>
        <article className="metricCard">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <span className="metricIcon metricIcon-emerald"><Icon name="analytics" /></span>
            {data.dailyTrend.length > 1 && <Sparkline data={data.dailyTrend} color="var(--green)" />}
          </div>
          <strong className="metricValue">{data.conversations.last_7d}</strong>
          <h2>Last 7 days</h2>
          <p>{data.conversations.last_30d} in last 30 days</p>
        </article>
        <article className="metricCard">
          <span className="metricIcon metricIcon-blue"><Icon name="globe" /></span>
          <strong className="metricValue">{data.messages.total}</strong>
          <h2>Total messages</h2>
          <p>{data.messages.user_messages} from users, {data.messages.assistant_messages} from AI</p>
        </article>
        <article className="metricCard">
          <span className="metricIcon metricIcon-violet"><Icon name="knowledge" /></span>
          <strong className="metricValue">{data.avgTurnsPerConversation}</strong>
          <h2>Avg turns / conversation</h2>
          <p>{data.knowledge.documents} docs, {data.knowledge.chunks} chunks</p>
        </article>
      </section>

      {lastUpdated && (
        <p style={{ color: "var(--muted)", fontSize: ".75rem", marginTop: "-.5rem" }}>
          Live data � updated {lastUpdated.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </p>
      )}

      {data.recentActivity.length > 0 && (
        <section className="contentSection" aria-labelledby="activity-heading">
          <SectionHeading
            eyebrow="Activity"
            title="Last 30 days"
            description="Workspace activity breakdown."
            headingId="activity-heading"
          />
          <div style={{ display: "grid", gap: ".5rem" }}>
            {data.recentActivity.map((item) => (
              <div
                key={item.action}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: ".65rem .85rem",
                  border: "1px solid var(--line)",
                  borderRadius: "10px",
                  background: "var(--surface)",
                  fontSize: ".8125rem",
                }}
              >
                <span style={{ color: "var(--ink)" }}>
                  {ACTION_LABELS[item.action] ?? item.action}
                </span>
                <strong style={{ color: "var(--accent)" }}>{item.count}</strong>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

