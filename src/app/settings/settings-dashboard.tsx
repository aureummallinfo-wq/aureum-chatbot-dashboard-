"use client";

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import styles from "./settings.module.css";

type Workspace = { id: string; name: string; slug: string };
type Profile = { id: string; name: string; email: string };
type Member = { id: string; name: string; email: string; role: string; joinedAt: string };
type SettingsData = {
  workspace: Workspace;
  profile: Profile;
  membership: { role: string };
  members: Member[];
};
type RequestError = { status: number; message: string };
type Section = "workspace" | "profile";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isSettingsData(value: unknown): value is SettingsData {
  if (!isRecord(value) || !isRecord(value.workspace) || !isRecord(value.profile) || !isRecord(value.membership) || !Array.isArray(value.members)) return false;
  const { workspace, profile, membership, members } = value;
  return (
    typeof workspace.id === "string" &&
    typeof workspace.name === "string" &&
    typeof workspace.slug === "string" &&
    typeof profile.id === "string" &&
    typeof profile.name === "string" &&
    typeof profile.email === "string" &&
    typeof membership.role === "string" &&
    members.every((member) =>
      isRecord(member) &&
      typeof member.id === "string" &&
      typeof member.name === "string" &&
      typeof member.email === "string" &&
      typeof member.role === "string" &&
      typeof member.joinedAt === "string",
    )
  );
}

function messageForStatus(status: number, fallback: string): string {
  if (status === 401) return "Your session has expired. Sign in again to continue.";
  if (status === 403) return "Your access to this workspace has changed. Refresh the page to see your current permissions.";
  return fallback;
}

async function readError(response: Response, fallback: string): Promise<RequestError> {
  let message = fallback;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && body.error.trim()) message = body.error;
  } catch {
    // The status still describes the failure if the response has no JSON body.
  }
  return { status: response.status, message: messageForStatus(response.status, message) };
}

function nameError(value: string): string | null {
  const length = value.trim().length;
  if (length < 2) return "Use at least 2 characters.";
  if (length > 80) return "Use 80 characters or fewer.";
  return null;
}

function roleLabel(role: string): string {
  return role ? role.charAt(0).toUpperCase() + role.slice(1).replaceAll("_", " ") : "Member";
}

function joinedLabel(date: string): string {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "—" : new Intl.DateTimeFormat("en", { month: "short", year: "numeric" }).format(parsed);
}

export function SettingsDashboard() {
  const router = useRouter();
  const [data, setData] = useState<SettingsData | null>(null);
  const [workspaceName, setWorkspaceName] = useState("");
  const [profileName, setProfileName] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<RequestError | null>(null);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState<Section | null>(null);
  const [saveErrors, setSaveErrors] = useState<Partial<Record<Section, string>>>({});
  const [success, setSuccess] = useState<Section | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard/settings", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw await readError(response, "Settings could not be loaded.");
        const body: unknown = await response.json();
        if (!isSettingsData(body)) throw { status: 0, message: "Settings returned an unexpected response. Try again." } satisfies RequestError;
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setData(body);
        setWorkspaceName(body.workspace.name);
        setProfileName(body.profile.name);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setData(null);
        setLoadError(isRecord(error) && typeof error.message === "string"
          ? { status: typeof error.status === "number" ? error.status : 0, message: error.message }
          : { status: 0, message: "Settings could not be loaded. Check your connection and try again." });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [retry]);

  const canManageWorkspace = data?.membership.role === "owner" || data?.membership.role === "admin";
  const workspaceChanged = !!data && workspaceName.trim() !== data.workspace.name;
  const profileChanged = !!data && profileName.trim() !== data.profile.name;

  async function save(section: Section, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || saving || (section === "workspace" && !canManageWorkspace)) return;
    const current = section === "workspace" ? workspaceName : profileName;
    const validation = nameError(current);
    if (validation) {
      setSaveErrors((previous) => ({ ...previous, [section]: validation }));
      return;
    }
    setSaving(section);
    setSuccess(null);
    setSaveErrors((previous) => ({ ...previous, [section]: "" }));
    try {
      const response = await fetch(`/api/dashboard/settings/${section}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: current.trim() }),
      });
      if (!response.ok) throw await readError(response, "Changes could not be saved.");
      const body: unknown = await response.json();
      if (!isRecord(body)) throw { status: 0, message: "The save response was incomplete. Refresh to check your changes." } satisfies RequestError;
      if (section === "workspace") {
        const workspace = body.workspace;
        if (!isRecord(workspace) || typeof workspace.id !== "string" || typeof workspace.name !== "string" || typeof workspace.slug !== "string") {
          throw { status: 0, message: "The save response was incomplete. Refresh to check your changes." } satisfies RequestError;
        }
        const updated: Workspace = { id: workspace.id, name: workspace.name, slug: workspace.slug };
        setData((previous) => previous ? { ...previous, workspace: updated } : previous);
        setWorkspaceName(updated.name);
      } else {
        const profile = body.profile;
        if (!isRecord(profile) || typeof profile.id !== "string" || typeof profile.name !== "string" || typeof profile.email !== "string") {
          throw { status: 0, message: "The save response was incomplete. Refresh to check your changes." } satisfies RequestError;
        }
        const updated: Profile = { id: profile.id, name: profile.name, email: profile.email };
        setData((previous) => previous ? { ...previous, profile: updated, members: previous.members.map((member) => member.id === updated.id ? { ...member, name: updated.name } : member) } : previous);
        setProfileName(updated.name);
      }
      setSuccess(section);
      router.refresh();
    } catch (error: unknown) {
      if (isRecord(error) && (error.status === 401 || error.status === 403)) {
        if (typeof error.message === "string") setSaveErrors((previous) => ({ ...previous, [section]: error.message as string }));
        setLoading(true);
        setData(null);
        setRetry((value) => value + 1);
        return;
      }
      const message = isRecord(error) && typeof error.message === "string" ? error.message : "Changes could not be saved. Try again.";
      setSaveErrors((previous) => ({ ...previous, [section]: message }));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <PageEyebrow>WORKSPACE / SETTINGS</PageEyebrow>
          <h1>Settings</h1>
          <p>Manage your workspace identity, your profile, and the Aureum brand.</p>
        </div>
        {data && <span className={styles.rolePill}>{roleLabel(data.membership.role)} access</span>}
      </header>

      {loading && (
        <div className={styles.stateCard} role="status" aria-live="polite">
          <span className={styles.spinner} aria-hidden="true" />
          <span>Loading workspace settings…</span>
        </div>
      )}

      {!loading && loadError && (
        <div className={styles.stateCard} role="alert">
          <span className={styles.stateIcon}><Icon name="settings" /></span>
          <h2>Settings are unavailable</h2>
          <p>{loadError.message}</p>
          <div className={styles.stateActions}>
            {loadError.status === 401 && <Link className={styles.primaryButton} href="/login">Sign in</Link>}
            <button type="button" className={styles.secondaryButton} onClick={() => { setLoading(true); setLoadError(null); setData(null); setRetry((value) => value + 1); }}>Try again</button>
          </div>
        </div>
      )}

      {!loading && data && (
        <>
          <div className={styles.summary}>
            <div className={styles.workspaceAvatar} aria-hidden="true">{data.workspace.name.slice(0, 1).toUpperCase()}</div>
            <div className={styles.summaryName}>
              <span>Current workspace</span>
              <strong>{data.workspace.name}</strong>
              <small>{data.workspace.slug}</small>
            </div>
            <span className={styles.summaryMembers}>{data.members.length} {data.members.length === 1 ? "member" : "members"}</span>
          </div>

          <div className={styles.primaryGrid}>
            <section className={styles.card} aria-labelledby="workspace-title">
              <div className={styles.cardHead}>
                <span className={styles.cardGlyph}><Icon name="globe" /></span>
                <div><h2 id="workspace-title">Workspace identity</h2><p>Name displayed across your dashboard.</p></div>
              </div>
              <form onSubmit={(event) => void save("workspace", event)}>
                <label className={styles.label} htmlFor="workspace-name">Workspace name</label>
                <input id="workspace-name" className={styles.input} type="text" autoComplete="organization" maxLength={80} value={workspaceName} onChange={(event) => { setWorkspaceName(event.target.value); setSaveErrors((previous) => ({ ...previous, workspace: "" })); setSuccess(null); }} disabled={!canManageWorkspace || !!saving} aria-describedby="workspace-hint workspace-feedback" aria-invalid={!!saveErrors.workspace} />
                <p id="workspace-hint" className={styles.hint}>{canManageWorkspace ? "2–80 characters. This changes the display name only." : "Only workspace owners and admins can edit this name."}</p>
                <div className={styles.metaRow}><span>Workspace slug</span><code>{data.workspace.slug}</code></div>
                <div id="workspace-feedback" className={styles.feedback} aria-live="polite">
                  {saveErrors.workspace && <span className={styles.error} role="alert">{saveErrors.workspace}</span>}
                  {!saveErrors.workspace && success === "workspace" && <span className={styles.saved}>Workspace name saved.</span>}
                  {!saveErrors.workspace && workspaceChanged && <span>Unsaved changes</span>}
                </div>
                {canManageWorkspace && (
                  <div className={styles.actions}>
                    <button className={styles.secondaryButton} type="button" disabled={!workspaceChanged || !!saving} onClick={() => { setWorkspaceName(data.workspace.name); setSaveErrors((previous) => ({ ...previous, workspace: "" })); setSuccess(null); }}>Reset</button>
                    <button className={styles.primaryButton} type="submit" disabled={!workspaceChanged || !!saving}>{saving === "workspace" ? "Saving…" : "Save workspace"}</button>
                  </div>
                )}
              </form>
            </section>

            <section className={styles.card} aria-labelledby="profile-title">
              <div className={styles.cardHead}>
                <span className={styles.cardGlyph}><Icon name="settings" /></span>
                <div><h2 id="profile-title">Your profile</h2><p>The name your team sees in this workspace.</p></div>
              </div>
              <form onSubmit={(event) => void save("profile", event)}>
                <label className={styles.label} htmlFor="profile-name">Display name</label>
                <input id="profile-name" className={styles.input} type="text" autoComplete="name" maxLength={80} value={profileName} onChange={(event) => { setProfileName(event.target.value); setSaveErrors((previous) => ({ ...previous, profile: "" })); setSuccess(null); }} disabled={!!saving} aria-describedby="profile-hint profile-feedback" aria-invalid={!!saveErrors.profile} />
                <p id="profile-hint" className={styles.hint}>2–80 characters.</p>
                <label className={styles.label} htmlFor="profile-email">Email address</label>
                <input id="profile-email" className={styles.input} type="email" autoComplete="email" value={data.profile.email} readOnly aria-describedby="email-hint" />
                <p id="email-hint" className={styles.hint}>Your sign-in email is managed by your account.</p>
                <div id="profile-feedback" className={styles.feedback} aria-live="polite">
                  {saveErrors.profile && <span className={styles.error} role="alert">{saveErrors.profile}</span>}
                  {!saveErrors.profile && success === "profile" && <span className={styles.saved}>Profile name saved.</span>}
                  {!saveErrors.profile && profileChanged && <span>Unsaved changes</span>}
                </div>
                <div className={styles.actions}>
                  <button className={styles.secondaryButton} type="button" disabled={!profileChanged || !!saving} onClick={() => { setProfileName(data.profile.name); setSaveErrors((previous) => ({ ...previous, profile: "" })); setSuccess(null); }}>Reset</button>
                  <button className={styles.primaryButton} type="submit" disabled={!profileChanged || !!saving}>{saving === "profile" ? "Saving…" : "Save profile"}</button>
                </div>
              </form>
            </section>
          </div>

          <div className={styles.secondaryGrid}>
            <section className={styles.card} aria-labelledby="brand-title">
              <div className={styles.cardHead}>
                <span className={styles.cardGlyph}><Icon name="globe" /></span>
                <div><h2 id="brand-title">Aureum brand</h2><p>Official mark for your workspace materials.</p></div>
              </div>
              <div className={styles.brandPreviews}>
                <div className={styles.brandDark}><Image src="/brand/aureum-mark-512.webp" alt="Aureum gradient mark" width={120} height={120} unoptimized /></div>
                <div className={styles.brandLight}><Image src="/brand/aureum-mark-512.webp" alt="" width={120} height={120} unoptimized /></div>
              </div>
              <div className={styles.brandFoot}>
                <span>Transparent WebP · 4096 × 4096</span>
                <a className={styles.downloadLink} href="/brand/aureum-mark-4096.webp" download="aureum-mark-4096.webp">Download 4K WebP <span aria-hidden="true">↗</span></a>
              </div>
            </section>

            <section className={styles.card} aria-labelledby="tools-title">
              <div className={styles.cardHead}>
                <span className={styles.cardGlyph}><Icon name="key" /></span>
                <div><h2 id="tools-title">Connected surfaces</h2><p>Configure where your assistant appears.</p></div>
              </div>
              <div className={styles.shortcutList}>
                <Link href="/settings/widget" className={styles.shortcut}><span className={styles.shortcutIcon}><Icon name="globe" /></span><span><strong>Website widget</strong><small>Appearance and installation</small></span><span className={styles.chevron} aria-hidden="true">→</span></Link>
                <Link href="/settings/api-keys" className={styles.shortcut}><span className={styles.shortcutIcon}><Icon name="key" /></span><span><strong>API keys</strong><small>Provider connection status</small></span><span className={styles.chevron} aria-hidden="true">→</span></Link>
              </div>
            </section>
          </div>

          <section className={styles.card} aria-labelledby="members-title">
            <div className={styles.membersHead}>
              <div className={styles.cardHead}><span className={styles.cardGlyph}><Icon name="settings" /></span><div><h2 id="members-title">Team members</h2><p>People with access to this workspace.</p></div></div>
              <span className={styles.countPill}>{data.members.length} total</span>
            </div>
            {data.members.length === 0 ? <p className={styles.emptyMembers}>No members were returned for this workspace.</p> : (
              <div className={styles.memberList}>
                <div className={styles.memberHeader} aria-hidden="true"><span>Member</span><span>Role</span><span>Joined</span></div>
                {data.members.map((member) => (
                  <div className={styles.memberRow} key={member.id}>
                    <div className={styles.memberIdentity}><span className={styles.memberAvatar} aria-hidden="true">{member.name.slice(0, 1).toUpperCase() || "A"}</span><span className={styles.memberDetails}><strong>{member.name || member.email}</strong><small>{member.email}</small></span></div>
                    <span className={styles.memberRole}>{roleLabel(member.role)}</span>
                    <span className={styles.joined}>{joinedLabel(member.joinedAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
