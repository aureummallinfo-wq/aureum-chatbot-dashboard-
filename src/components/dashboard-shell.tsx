import Link from "next/link";
import type { ReactNode } from "react";
import { getWorkspace } from "@/lib/auth/workspace";
import { getSqlExecutor } from "@/lib/db/neon";
import { Icon } from "./dashboard-primitives";
import { LogoutButton } from "./logout-button";
import { SidebarCollapseToggle } from "./sidebar-collapse-toggle";
import { BrandMark } from "./brand-mark";
export { Icon, PageEyebrow, SectionHeading } from "./dashboard-primitives";
export type { IconName } from "./dashboard-primitives";

type NavigationKey = "overview" | "conversations" | "studio" | "knowledge" | "testlab" | "analytics" | "apikeys" | "widget" | "settings" | "team" | "activity";

const primaryNavigation = [
  { key: "overview", label: "Overview", href: "/", icon: "overview" },
  { key: "conversations", label: "Conversations", href: "/conversations", icon: "conversation" },
  { key: "studio", label: "AI Studio", href: "/studio", icon: "studio" },
] as const;

const lifecycleNavigation = [
  { key: "knowledge", label: "Knowledge", icon: "knowledge", href: "/studio/knowledge" },
  { key: "testlab", label: "Test Lab", icon: "test", href: "/studio/test-lab" },
  { key: "analytics", label: "Analytics", icon: "analytics", href: "/analytics" },
  { key: "apikeys", label: "API access", icon: "key", href: "/settings/api-keys" },
  { key: "widget", label: "Widget", icon: "globe", href: "/settings/widget" },
  { key: "team", label: "Team", icon: "users", href: "/settings/team" },
  { key: "activity", label: "Activity", icon: "audit", href: "/settings/activity" },
] as const;

const pageLabels: Record<NavigationKey, { section: string; page: string }> = {
  overview: { section: "Workspace", page: "Overview" },
  conversations: { section: "Operate", page: "Conversations" },
  studio: { section: "Build", page: "AI Studio" },
  knowledge: { section: "Train", page: "Knowledge" },
  analytics: { section: "Measure", page: "Analytics" },
  testlab: { section: "Validate", page: "Test Lab" },
  apikeys: { section: "Settings", page: "API access" },
  widget: { section: "Deploy", page: "Chat Widget" },
  settings: { section: "Workspace", page: "Settings" },
  team: { section: "Settings", page: "Team" },
  activity: { section: "Settings", page: "Activity" },
};

function NavigationGroups({ active, canViewActivity }: { active: NavigationKey; canViewActivity: boolean }) {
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
        {lifecycleNavigation.filter((item) => item.key !== "activity" || canViewActivity).map((item) => (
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

async function currentMembership(userId: string, workspaceId: string): Promise<{ name: string; role: "owner" | "admin" | "member" | null } | null> {
  try {
    const rows = await getSqlExecutor().query(
      "SELECT m.role, w.name FROM chatbot_workspace_members m JOIN chatbot_workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND m.workspace_id = $2 LIMIT 1",
      [userId, workspaceId],
    );
    const membership = rows[0] as { role?: unknown; name?: unknown } | undefined;
    if (!membership || typeof membership.name !== "string" || !membership.name.trim()) return null;
    const role = membership.role;
    return {
      name: membership.name,
      role: role === "owner" || role === "admin" || role === "member" ? role : null,
    };
  } catch {
    return null;
  }
}

export async function DashboardShell({ active, children }: { active: NavigationKey; children: ReactNode }) {
  const page = pageLabels[active];
  const { userId, workspaceId } = await getWorkspace();
  const membership = await currentMembership(userId, workspaceId);
  const workspaceName = membership?.name ?? "Workspace";
  const role = membership?.role ?? null;
  const initials = workspaceInitials(workspaceName);
  const currentEnvironment = environmentLabel(process.env.CHATBOT_DEPLOYMENT_ENVIRONMENT);

  return (
    <div className="dashboardShell">
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="sidebarHeader">
          <Link className="sidebarBrand" href="/" aria-label="Aureum AI Platform home" title="Aureum AI Platform home">
            <BrandMark />
            <span className="brandWordmark"><strong>Aureum</strong><small>AI Control Center</small></span>
          </Link>
          <SidebarCollapseToggle />
        </div>
        <div className="workspaceIdentity" title={workspaceName}>
          <span aria-hidden="true">{initials}</span>
          <div><strong>{workspaceName}</strong><small>{currentEnvironment} workspace</small></div>
        </div>
        <nav className="sidebarNav" id="desktop-sidebar-nav">
          <NavigationGroups active={active} canViewActivity={role === "owner" || role === "admin"} />
        </nav>
        <div className="sidebarBottom">
          <Link aria-label="Settings" aria-current={active === "settings" ? "page" : undefined} className={`sidebarLink sidebarUtility${active === "settings" ? " sidebarLinkActive" : ""}`} href="/settings" title="Settings">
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
                <BrandMark />
                <div><strong>Aureum AI</strong><small>{workspaceName}</small></div>
              </div>
              <nav aria-label="Mobile navigation" className="mobileNavigationLinks">
                <NavigationGroups active={active} canViewActivity={role === "owner" || role === "admin"} />
              </nav>
              <div className="mobileNavigationFooter">
                <Link aria-label="Settings" aria-current={active === "settings" ? "page" : undefined} className={`sidebarLink sidebarUtility${active === "settings" ? " sidebarLinkActive" : ""}`} href="/settings">
                  <Icon name="settings" /><span className="navLabel">Settings</span>
                </Link>
                <LogoutButton />
              </div>
            </div>
          </details>
          <div className="breadcrumbs" aria-label="Breadcrumb"><span>{page.section}</span><span aria-hidden="true">/</span><strong>{page.page}</strong></div>
          <div className="topbarUtilities">
            <span className="environmentPill"><span aria-hidden="true" />{currentEnvironment}</span>
            <div className="profileBadge" aria-label={role ? `${workspaceName} ${roleLabel(role)}` : workspaceName}><span>{initials}</span><div><strong>{workspaceName}</strong>{role && <small>{roleLabel(role)}</small>}</div></div>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

