import { DashboardShell, PageEyebrow } from "@/components/dashboard-shell";
import { ConversationsDashboard } from "./conversations-dashboard";

export const dynamic = "force-dynamic";

export default function ConversationsPage() {
  return (
    <DashboardShell active="conversations">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero conversationHero" style={{ marginBottom: "24px" }}>
          <div className="pageHeroCopy">
            <PageEyebrow>Conversations</PageEyebrow>
            <h1>Every prospect conversation in one place.</h1>
            <p>
              See active chats, message history, and visitor activity at a glance.
            </p>
          </div>
        </section>

        <ConversationsDashboard />
      </main>
    </DashboardShell>
  );
}
