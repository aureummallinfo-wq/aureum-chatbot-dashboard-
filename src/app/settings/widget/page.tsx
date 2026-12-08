import { DashboardShell } from "@/components/dashboard-shell";
import { WidgetDashboard } from "./widget-dashboard";

export const dynamic = "force-dynamic";

export default function WidgetPage() {
  return (
    <DashboardShell active="widget">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <WidgetDashboard />
      </main>
    </DashboardShell>
  );
}


