import Link from "next/link";
import { DashboardShell, SectionHeading } from "@/components/dashboard-shell";
import { SystemPromptEditor } from "./system-prompt-editor";

export const dynamic = "force-dynamic";

export default function SystemPromptPage() {
  return (
    <DashboardShell active="studio">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <Link
          href="/studio"
          style={{ display: "inline-flex", marginBottom: 20, color: "var(--muted)", fontSize: 13, fontWeight: 600 }}
        >
          ← AI Studio
        </Link>
        <SectionHeading
          eyebrow="AI Studio / Configure"
          title="System Prompt"
          description="Edit the instructions used by the customer chat widget."
        />
        <SystemPromptEditor />
      </main>
    </DashboardShell>
  );
}
