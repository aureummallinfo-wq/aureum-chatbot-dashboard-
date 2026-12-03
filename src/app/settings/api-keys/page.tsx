import { DashboardShell } from "@/components/dashboard-shell";
import { ApiAccessDashboard } from "./api-access-dashboard";

export const dynamic = "force-dynamic";

export default function ApiKeysPage() {
  return (
    <DashboardShell active="apikeys">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <ApiAccessDashboard />
      </main>
    </DashboardShell>
  );
}
