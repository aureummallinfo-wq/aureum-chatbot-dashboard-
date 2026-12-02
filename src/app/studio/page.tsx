import Link from "next/link";
import { DashboardShell, Icon, type IconName, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";

const modules: readonly {
  title: string;
  description: string;
  icon: IconName;
  metric: string;
  href?: string;
}[] = [
  { title: "System Prompt", description: "Define your chatbot's personality, instructions, and behavior for every conversation.", icon: "agent", metric: "AI identity", href: "/studio/system-prompt" },
  { title: "Knowledge", description: "Manage what your chatbot knows — facts, product details, and FAQs organized by service.", icon: "knowledge", metric: "Fact library", href: "/studio/knowledge" },
  { title: "API Keys", description: "Configure OpenAI, Retell, and other provider keys for your chatbot.", icon: "key", metric: "Integrations", href: "/settings/api-keys" },
  { title: "Test Lab", description: "Test your chatbot with different personas and scenarios.", icon: "test", metric: "Automated QA", href: "/studio/test-lab" },
  { title: "Agents", description: "Configure AI agent behavior, models, and version policies.", icon: "agent", metric: "Version control", href: "/studio/agents" },
];

export default function StudioPage() {
  return (
    <DashboardShell active="studio">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero">
          <div className="pageHeroCopy">
            <PageEyebrow>AI Studio</PageEyebrow>
            <h1>Build and manage your Aureum chatbot.</h1>
            <p>
              Configure knowledge, API integrations, and test before going live.
              Integration credentials must never be pasted into this page.
            </p>
          </div>
          <div className="pageHeroActions">
            <Link className="button buttonPrimary" href="/studio/knowledge">Manage Knowledge <Icon name="arrow" size={16} /></Link>
          </div>
        </section>

        <section className="contentSection" aria-labelledby="modules-heading">
          <SectionHeading eyebrow="Modules" title="Everything you need" description="Four focused tools to build, train, and test your chatbot." headingId="modules-heading" />
          <div className="moduleGrid">
            {modules.map((item) => {
              const content = (
                <>
                  <div className="moduleCardTop"><span className="moduleIcon"><Icon name={item.icon} size={21} /></span><span className="statusBadge statusSuccess"><span />Ready</span></div>
                  <div><h3>{item.title}</h3><p>{item.description}</p></div>
                  <div className="moduleCardFooter"><span>{item.metric}</span><span className="moduleArrow"><Icon name="arrow" size={16} /></span></div>
                </>
              );
              return item.href ? <Link className="moduleCard moduleCardLink" href={item.href} key={item.title}>{content}</Link> : <article className="moduleCard" key={item.title}>{content}</article>;
            })}
          </div>
        </section>
      </main>
    </DashboardShell>
  );
}
