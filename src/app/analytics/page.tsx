import { DashboardShell } from "@/components/dashboard-shell";
import { AnalyticsDashboard } from "./analytics-dashboard";

export const dynamic = "force-dynamic";

export default function AnalyticsPage() {
  return (
    <DashboardShell active="analytics">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <AnalyticsDashboard />
      </main>
    </DashboardShell>
  );
}
