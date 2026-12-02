import { DashboardShell, SectionHeading } from "@/components/dashboard-shell";
import { WidgetCustomize } from "./widget-customize";
import { WidgetEmbed } from "./widget-embed";

export const dynamic = "force-dynamic";

export default function WidgetPage() {
  return (
    <DashboardShell active="widget">
      <div className="pageContent">
        <SectionHeading
          eyebrow="Deploy"
          title="Chat Widget"
          description="Embed the Aureum chatbot on your website with a single script tag."
        />
        <WidgetCustomize />
        <WidgetEmbed />
      </div>
    </DashboardShell>
  );
}
