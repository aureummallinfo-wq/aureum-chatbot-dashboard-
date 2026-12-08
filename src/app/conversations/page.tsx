import { DashboardShell, PageEyebrow } from "@/components/dashboard-shell";
import { ConversationsDashboard } from "./conversations-dashboard";

export const dynamic = "force-dynamic";

export default function ConversationsPage() {
  return (
    <DashboardShell active="conversations">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero conversationHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Conversations</PageEyebrow>
            <h1>Conversation inbox</h1>
            <p>
              Review website conversations, visitor activity, and AI replies from one workspace.
            </p>
          </div>
        </section>

        <ConversationsDashboard />
      </main>
    </DashboardShell>
  );
}

