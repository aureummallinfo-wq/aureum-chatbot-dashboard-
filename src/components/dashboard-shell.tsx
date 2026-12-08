import Link from "next/link";
import type { ReactNode } from "react";
import { getWorkspace } from "@/lib/auth/workspace";
import { Icon } from "./dashboard-primitives";
import { LogoutButton } from "./logout-button";
import { ErrorBoundary } from "./error-boundary";
import { NotificationBell } from "./notification-bell";
export { Icon, PageEyebrow, SectionHeading } from "./dashboard-primitives";
export type { IconName } from "./dashboard-primitives";

type NavigationKey = "overview" | "conversations" | "studio" | "knowledge" | "testlab" | "analytics" | "apikeys" | "widget" | "team" | "workspace";

const primaryNavigation = [
  { key: "overview", label: "Overview", href: "/", icon: "overview" },
  { key: "conversations", label: "Conversations", href: "/conversations", icon: "conversation" },
  { key: "studio", label: "AI Studio", href: "/studio", icon: "studio" },
] as const;

const lifecycleNavigation = [
  { key: "knowledge", label: "Knowledge", icon: "knowledge", href: "/studio/knowledge" },
  { key: "testlab", label: "Test Lab", icon: "test", href: "/studio/test-lab" },
  { key: "analytics", label: "Analytics", icon: "analytics", href: "/analytics" },
  { key: "apikeys", label: "API Keys", icon: "key", href: "/settings/api-keys" },
  { key: "widget", label: "Widget", icon: "globe", href: "/settings/widget" },
  { key: "team", label: "Team", icon: "users", href: "/settings/team" },
  { key: "workspace", label: "Workspace", icon: "settings", href: "/settings/workspace" },
] as const;

const pageLabels: Record<NavigationKey, { section: string; page: string }> = {
  overview: { section: "Workspace", page: "Overview" },
  conversations: { section: "Operate", page: "Conversations" },
  studio: { section: "Build", page: "AI Studio" },
  knowledge: { section: "Train", page: "Knowledge" },
  analytics: { section: "Measure", page: "Analytics" },
  testlab: { section: "Validate", page: "Test Lab" },
  apikeys: { section: "Settings", page: "API Keys" },
  widget: { section: "Deploy", page: "Chat Widget" },
  team: { section: "Settings", page: "Team" },
  workspace: { section: "Settings", page: "Workspace" },
};

function NavigationGroups({ active }: { active: NavigationKey }) {
  return (
    <>
      <div className="navGroup">
        <p className="navGroupLabel">Workspace</p>
        {primaryNavigation.map((item) => (
          <Link
            aria-current={active === item.key ? "page" : undefined}
            aria-label={item.label}
            className={`sidebarLink${active === item.key ? " sidebarLinkActive" : ""}`}
            href={item.href}
            key={item.key}
            title={item.label}
          >
            <Icon name={item.icon} /><span className="navLabel">{item.label}</span>
          </Link>
        ))}
      </div>
      <div className="navGroup navLifecycle">
        <p className="navGroupLabel">Manage</p>
        {lifecycleNavigation.map((item) => (
          <Link
            aria-current={active === item.key ? "page" : undefined}
            aria-label={item.label}
            className={`sidebarLink${active === item.key ? " sidebarLinkActive" : ""}`}
            href={item.href}
            key={item.label}
            title={item.label}
          >
            <Icon name={item.icon} /><span className="navLabel">{item.label}</span>
          </Link>
        ))}
      </div>
    </>
  );
}

function roleLabel(role: string) {
  return role
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function workspaceInitials(name: string) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return initials || "AU";
}

function environmentLabel(value: string | undefined) {
  switch (value?.trim().toLowerCase()) {
    case "production": return "Production";
    case "staging": return "Staging";
    case "development": return "Development";
    default: return process.env.NODE_ENV === "production" ? "Production" : "Development";
  }
}

export async function DashboardShell({ active, children }: { active: NavigationKey; children: ReactNode }) {
  const page = pageLabels[active];
  const { workspace, role } = await getWorkspace();
  const initials = workspaceInitials(workspace.name);
  const currentEnvironment = environmentLabel(process.env.CHATBOT_DEPLOYMENT_ENVIRONMENT);

  return (
    <div className="dashboardShell">
      <aside className="sidebar" aria-label="Primary navigation">
        <Link className="sidebarBrand" href="/" aria-label="Aureum AI Platform home">
          <span className="brandMonogram" aria-hidden="true">A</span>
          <span className="brandWordmark"><strong>Aureum</strong><small>AI Control Center</small></span>
        </Link>
        <div className="workspaceIdentity" title={workspace.name}>
          <span aria-hidden="true">{initials}</span>
          <div><strong>{workspace.name}</strong><small>{currentEnvironment} workspace</small></div>
        </div>
        <nav className="sidebarNav">
          <NavigationGroups active={active} />
        </nav>
        <div className="sidebarBottom">
          <Link aria-label="Settings" className="sidebarLink sidebarUtility" href="/settings/api-keys" title="Settings">
            <Icon name="settings" /><span className="navLabel">Settings</span>
          </Link>
          <LogoutButton />
        </div>
      </aside>
      <div className="dashboardMain">
        <header className="appTopbar">
          <details className="mobileNavigation">
            <summary className="mobileMenuTrigger"><Icon name="menu" /><span>Menu</span></summary>
            <div className="mobileNavigationPanel">
              <div className="mobileNavigationHeader">
                <span className="brandMonogram" aria-hidden="true">A</span>
                <div><strong>Aureum AI</strong><small>{workspace.name}</small></div>
              </div>
              <nav aria-label="Mobile navigation" className="mobileNavigationLinks">
                <NavigationGroups active={active} />
              </nav>
              <div className="mobileNavigationFooter">
                <Link aria-label="Settings" className="sidebarLink sidebarUtility" href="/settings/api-keys">
                  <Icon name="settings" /><span className="navLabel">Settings</span>
                </Link>
                <LogoutButton />
              </div>
            </div>
          </details>
          <div className="breadcrumbs" aria-label="Breadcrumb"><span>{page.section}</span><span aria-hidden="true">/</span><strong>{page.page}</strong></div>
          <div className="topbarUtilities">
            <NotificationBell />
            <span className="environmentPill"><span aria-hidden="true" />{currentEnvironment}</span>
            <div className="profileBadge" aria-label={`${workspace.name} ${roleLabel(role)}`}><span>{initials}</span><div><strong>{workspace.name}</strong><small>{roleLabel(role)}</small></div></div>
          </div>
        </header>
        <ErrorBoundary>{children}</ErrorBoundary>
      </div>
    </div>
  );
}


