import { DashboardShell } from "@/components/dashboard-shell";
import { WorkspaceSettings } from "./workspace-settings";

export const dynamic = "force-dynamic";

export default function WorkspaceSettingsPage() {
  return (
    <DashboardShell active="overview">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <WorkspaceSettings />
      </main>
    </DashboardShell>
  );
}

