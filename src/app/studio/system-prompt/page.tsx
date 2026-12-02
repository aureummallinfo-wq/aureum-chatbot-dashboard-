import { DashboardShell, SectionHeading } from "@/components/dashboard-shell";
import { SystemPromptEditor } from "./system-prompt-editor";

export const dynamic = "force-dynamic";

export default function SystemPromptPage() {
  return (
    <DashboardShell active="studio">
      <div className="pageContent">
        <SectionHeading
          eyebrow="AI Studio"
          title="System Prompt"
          description="Define your chatbot's personality, instructions, and behavior."
        />
        <SystemPromptEditor />
      </div>
    </DashboardShell>
  );
}
