import { DashboardShell } from "@/components/dashboard-shell";
import { TeamDashboard } from "./team-dashboard";

export const dynamic = "force-dynamic";

export default function TeamPage() {
  return (
    <DashboardShell active="team">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <TeamDashboard />
      </main>
    </DashboardShell>
  );
}

