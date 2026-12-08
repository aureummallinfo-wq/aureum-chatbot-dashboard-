import { DashboardShell, PageEyebrow } from "@/components/dashboard-shell";
import { AnalyticsDashboard } from "./analytics-dashboard";

export const dynamic = "force-dynamic";

export default function AnalyticsPage() {
  return (
    <DashboardShell active="analytics">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero analyticsHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Analytics</PageEyebrow>
            <h1>Understand how your chatbot performs.</h1>
            <p>Track conversations, leads, and channel usage across time.</p>
          </div>
        </section>
        <AnalyticsDashboard />
      </main>
    </DashboardShell>
  );
}

