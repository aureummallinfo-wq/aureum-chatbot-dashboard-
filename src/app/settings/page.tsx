import { DashboardShell } from "@/components/dashboard-shell";
import { SettingsDashboard } from "./settings-dashboard";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  return (
    <DashboardShell active="apikeys">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <SettingsDashboard />
      </main>
    </DashboardShell>
  );
}
