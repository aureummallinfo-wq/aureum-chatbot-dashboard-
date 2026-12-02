import { DashboardShell } from "@/components/dashboard-shell";
import { ApiKeysDashboard } from "./api-keys-dashboard";

export const dynamic = "force-dynamic";

export default function ApiKeysPage() {
  return (
    <DashboardShell active="apikeys">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <ApiKeysDashboard />
      </main>
    </DashboardShell>
  );
}
