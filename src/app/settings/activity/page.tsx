import { DashboardShell } from "@/components/dashboard-shell";
import { ActivityDashboard } from "./activity-dashboard";

export const dynamic = "force-dynamic";

export default function ActivityPage() {
  return (
    <DashboardShell active="activity">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <ActivityDashboard />
      </main>
    </DashboardShell>
  );
}
