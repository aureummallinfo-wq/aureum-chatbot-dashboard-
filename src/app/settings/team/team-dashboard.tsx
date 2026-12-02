"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import styles from "./team.module.css";

type Role = "owner" | "admin" | "member";
type EditableRole = "admin" | "member";
type InviteStatus = "pending" | "expired" | "revoked" | "accepted";
type Member = { id: string; name: string; email: string; role: Role; joinedAt: string; canChangeRole: boolean; canRemove: boolean };
type Invitation = { id: string; email: string; role: EditableRole; expiresAt: string; createdAt: string; status: InviteStatus; canRevoke: boolean };
type TeamData = {
  workspace: { id: string; name: string };
  membership: { role: Role };
  members: Member[];
  invitations: Invitation[];
  permissions: { inviteRoles: EditableRole[] };
};
type WorkspaceOption = { id: string; name: string; slug: string; role: Role };
type WorkspaceList = { workspaces: WorkspaceOption[]; activeWorkspaceId: string | null };
type RequestError = { status: number; message: string };
type Confirmation =
  | { kind: "role"; member: Member; role: EditableRole }
  | { kind: "remove"; member: Member }
  | { kind: "revoke"; invitation: Invitation };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function isRole(value: unknown): value is Role { return value === "owner" || value === "admin" || value === "member"; }
function isEditableRole(value: unknown): value is EditableRole { return value === "admin" || value === "member"; }
function isInviteStatus(value: unknown): value is InviteStatus { return value === "pending" || value === "expired" || value === "revoked" || value === "accepted"; }
function isTeamData(value: unknown): value is TeamData {
  if (!isRecord(value) || !isRecord(value.workspace) || !isRecord(value.membership) || !isRecord(value.permissions) || !Array.isArray(value.members) || !Array.isArray(value.invitations) || !Array.isArray(value.permissions.inviteRoles)) return false;
  return typeof value.workspace.id === "string" && typeof value.workspace.name === "string" && isRole(value.membership.role) &&
    value.permissions.inviteRoles.every(isEditableRole) &&
    value.members.every((m) => isRecord(m) && typeof m.id === "string" && typeof m.name === "string" && typeof m.email === "string" && isRole(m.role) && typeof m.joinedAt === "string" && typeof m.canChangeRole === "boolean" && typeof m.canRemove === "boolean") &&
    value.invitations.every((i) => isRecord(i) && typeof i.id === "string" && typeof i.email === "string" && isEditableRole(i.role) && typeof i.expiresAt === "string" && typeof i.createdAt === "string" && isInviteStatus(i.status) && typeof i.canRevoke === "boolean");
}
function isWorkspaceList(value: unknown): value is WorkspaceList {
  return isRecord(value) && Array.isArray(value.workspaces) && (typeof value.activeWorkspaceId === "string" || value.activeWorkspaceId === null) &&
    value.workspaces.every((w) => isRecord(w) && typeof w.id === "string" && typeof w.name === "string" && typeof w.slug === "string" && isRole(w.role));
}
function statusMessage(status: number, fallback: string): string {
  if (status === 401) return "Your session has expired. Sign in again to continue.";
  if (status === 403) return "Your access has changed. The team view will reload with your current permissions.";
  return fallback;
}
async function requestError(response: Response, fallback: string): Promise<RequestError> {
  let message = fallback;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && body.error.trim()) message = body.error;
  } catch {
    // Preserve status when a response has no JSON body.
  }
  return { status: response.status, message: statusMessage(response.status, message) };
}
function asRequestError(error: unknown, fallback: string): RequestError {
  return isRecord(error) && typeof error.message === "string"
    ? { status: typeof error.status === "number" ? error.status : 0, message: error.message }
    : { status: 0, message: fallback };
}
async function requestJson(url: string, init: RequestInit, fallback: string): Promise<unknown> {
  const response = await fetch(url, init);
  if (!response.ok) throw await requestError(response, fallback);
  return response.json();
}
function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(date);
}
function roleLabel(role: Role | EditableRole): string { return role.charAt(0).toUpperCase() + role.slice(1); }

export function TeamDashboard() {
  const router = useRouter();
  const [team, setTeam] = useState<TeamData | null>(null);
  const [teamLoading, setTeamLoading] = useState(true);
  const [teamError, setTeamError] = useState<RequestError | null>(null);
  const [teamRetry, setTeamRetry] = useState(0);
  const [workspaces, setWorkspaces] = useState<WorkspaceList | null>(null);
  const [workspacesLoading, setWorkspacesLoading] = useState(true);
  const [workspacesError, setWorkspacesError] = useState("");
  const [workspacesRetry, setWorkspacesRetry] = useState(0);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<EditableRole>("member");
  const [issuedLinks, setIssuedLinks] = useState<{ id: string; email: string; url: string }[]>([]);
  const [copyMessage, setCopyMessage] = useState<{ id: string; message: string } | null>(null);
  const [draftRoles, setDraftRoles] = useState<Record<string, EditableRole>>({});
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const cancelConfirmationRef = useRef<HTMLButtonElement>(null);
  const priorFocusRef = useRef<HTMLElement | null>(null);
  const [operation, setOperation] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    requestJson("/api/dashboard/team", { cache: "no-store", signal: controller.signal }, "Team access could not be loaded.")
      .then((body) => {
        if (controller.signal.aborted) return;
        if (!isTeamData(body)) throw { status: 0, message: "Team access returned an unexpected response." } satisfies RequestError;
        setTeam(body);
        setDraftRoles({});
        if (!body.permissions.inviteRoles.includes(inviteRole)) setInviteRole(body.permissions.inviteRoles[0] ?? "member");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setTeam(null);
        setTeamError(asRequestError(error, "Team access could not be loaded. Check your connection and try again."));
      })
      .finally(() => { if (!controller.signal.aborted) setTeamLoading(false); });
    return () => controller.abort();
    // Invite selection is retained between roster reloads; permissions are rechecked when the response arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamRetry]);

  useEffect(() => {
    const controller = new AbortController();
    requestJson("/api/dashboard/workspaces", { cache: "no-store", signal: controller.signal }, "Your workspaces could not be loaded.")
      .then((body) => {
        if (controller.signal.aborted) return;
        if (!isWorkspaceList(body)) throw new Error("Your workspaces returned an unexpected response.");
        setWorkspaces(body);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setWorkspaces(null);
        setWorkspacesError(asRequestError(error, "Your workspaces could not be loaded.").message);
      })
      .finally(() => { if (!controller.signal.aborted) setWorkspacesLoading(false); });
    return () => controller.abort();
  }, [workspacesRetry]);

  useEffect(() => {
    if (!confirmation) return;
    cancelConfirmationRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfirmation(null);
        priorFocusRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmation]);

  function openConfirmation(target: Confirmation) {
    priorFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirmation(target);
  }
  function closeConfirmation() {
    setConfirmation(null);
    priorFocusRef.current?.focus();
  }

  function reloadTeam() {
    setTeam(null);
    setTeamError(null);
    setTeamLoading(true);
    setTeamRetry((value) => value + 1);
  }
  function reloadWorkspaces() {
    setWorkspaces(null);
    setWorkspacesError("");
    setWorkspacesLoading(true);
    setWorkspacesRetry((value) => value + 1);
  }
  function refreshAccess(error: RequestError) {
    setActionError(error.message);
    if (error.status === 401 || error.status === 403) {
      setConfirmation(null);
      reloadTeam();
      reloadWorkspaces();
    }
  }

  async function createInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team || !team.permissions.inviteRoles.includes(inviteRole) || operation) return;
    setOperation("invite");
    setActionError("");
    setActionSuccess("");
    try {
      const body = await requestJson("/api/dashboard/team/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      }, "The invitation could not be created.");
      if (!isRecord(body) || !isRecord(body.invitation) || typeof body.invitation.id !== "string" || typeof body.invitation.email !== "string" || typeof body.inviteUrl !== "string" || !body.inviteUrl.trim()) throw new Error("The invitation was created, but the link was not returned. Create a new invitation if needed.");
      setIssuedLinks((previous) => [{ id: (body.invitation as Record<string, unknown>).id as string, email: (body.invitation as Record<string, unknown>).email as string, url: body.inviteUrl as string }, ...previous]);
      setInviteEmail("");
      setActionSuccess("Invitation created. Copy the link below to share it.");
      reloadTeam();
    } catch (error: unknown) {
      refreshAccess(asRequestError(error, "The invitation could not be created. Try again."));
    } finally { setOperation(""); }
  }

  async function confirmAction() {
    if (!confirmation || operation) return;
    const target = confirmation;
    setOperation(target.kind);
    setActionError("");
    setActionSuccess("");
    try {
      if (target.kind === "role") {
        await requestJson(`/api/dashboard/team/members/${encodeURIComponent(target.member.id)}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: target.role }),
        }, "The role could not be updated.");
        setActionSuccess(`${target.member.name || target.member.email} is now a ${target.role}.`);
      } else if (target.kind === "remove") {
        await requestJson(`/api/dashboard/team/members/${encodeURIComponent(target.member.id)}`, { method: "DELETE" }, "The member could not be removed.");
        setActionSuccess(`${target.member.name || target.member.email} was removed from this workspace.`);
      } else {
        await requestJson(`/api/dashboard/team/invitations/${encodeURIComponent(target.invitation.id)}`, { method: "DELETE" }, "The invitation could not be revoked.");
        setIssuedLinks((previous) => previous.filter((link) => link.id !== target.invitation.id));
        setActionSuccess("Invitation revoked.");
      }
      setConfirmation(null);
      reloadTeam();
    } catch (error: unknown) {
      refreshAccess(asRequestError(error, "The action could not be completed. Try again."));
    } finally { setOperation(""); }
  }

  async function copyLink(id: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopyMessage({ id, message: "Link copied." });
    } catch {
      setCopyMessage({ id, message: "Select the link and copy it manually." });
    }
  }

  async function switchWorkspace(workspaceId: string) {
    if (!workspaces || workspaceId === workspaces.activeWorkspaceId || operation) return;
    setOperation("switch");
    setActionError("");
    setActionSuccess("");
    try {
      const body = await requestJson("/api/dashboard/workspaces", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId }),
      }, "The workspace could not be switched.");
      if (!isRecord(body) || body.workspaceId !== workspaceId) throw new Error("The workspace switch response was incomplete. Refresh to check your active workspace.");
      setIssuedLinks([]);
      setConfirmation(null);
      reloadTeam();
      reloadWorkspaces();
      router.refresh();
      setActionSuccess("Workspace switched.");
    } catch (error: unknown) {
      refreshAccess(asRequestError(error, "The workspace could not be switched. Try again."));
    } finally { setOperation(""); }
  }

  const pendingInvites = team?.invitations.filter((invite) => invite.status === "pending") ?? [];

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div><PageEyebrow>WORKSPACE / ACCESS</PageEyebrow><h1>Team & access</h1><p>Manage who can work in this workspace.</p></div>
        <Link className={styles.settingsLink} href="/settings"><Icon name="settings" /> Workspace settings</Link>
      </header>

      {issuedLinks.length > 0 && <div className={styles.issuedLinks} role="status"><strong>New invitation links</strong><p>Copy and share these now. Links are shown only when created.</p>{issuedLinks.map((link) => <div className={styles.linkResult} key={link.id}><label htmlFor={`issued-link-${link.id}`}>{link.email}</label><input id={`issued-link-${link.id}`} className={styles.input} readOnly value={link.url} onFocus={(event) => event.target.select()} /><button className={styles.secondaryButton} type="button" onClick={() => void copyLink(link.id, link.url)}>Copy link</button><span aria-live="polite">{copyMessage?.id === link.id ? copyMessage.message : ""}</span></div>)}</div>}

      {teamLoading && <div className={styles.stateCard} role="status" aria-live="polite"><span className={styles.spinner} aria-hidden="true" />Loading team access…</div>}
      {!teamLoading && teamError && <div className={styles.stateCard} role="alert"><span className={styles.stateIcon}><Icon name="users" /></span><h2>Team access unavailable</h2><p>{teamError.message}</p><div className={styles.stateActions}>{teamError.status === 401 && <Link className={styles.primaryButton} href="/login">Sign in</Link>}<button className={styles.secondaryButton} type="button" onClick={reloadTeam}>Try again</button></div></div>}

      {!teamLoading && team && (
        <>
          <div className={styles.summaryGrid}>
            <div className={styles.summaryCard}><span>Workspace</span><strong className={styles.workspaceSummary}>{team.workspace.name}</strong><small>Current access</small></div>
            <div className={styles.summaryCard}><span>Members shown</span><strong>{team.members.length}</strong><small>Up to 200 active members</small></div>
            <div className={styles.summaryCard}><span>Your role</span><strong>{roleLabel(team.membership.role)}</strong><small>{pendingInvites.length} pending {pendingInvites.length === 1 ? "invite" : "invites"} in recent activity</small></div>
          </div>

          {(actionError || actionSuccess) && <div className={actionError ? styles.actionError : styles.actionSuccess} role={actionError ? "alert" : "status"}>{actionError || actionSuccess}{actionError.includes("session") && <Link href="/login">Sign in</Link>}</div>}

          <div className={styles.mainGrid}>
            <section className={styles.card} aria-labelledby="members-title">
              <div className={styles.cardHeader}><span className={styles.cardIcon}><Icon name="users" /></span><div><h2 id="members-title">Members</h2><p>Roles control workspace access and management.</p></div><span className={styles.count}>{team.members.length}</span></div>
              <div className={styles.memberList}>
                <div className={styles.memberColumns} aria-hidden="true"><span>Member</span><span>Role</span><span>Actions</span></div>
                {team.members.length === 0 && <p className={styles.empty}>No active members were returned.</p>}
                {team.members.map((member) => {
                  const roleDraft = draftRoles[member.id] ?? (member.role === "owner" ? "admin" : member.role);
                  return <div className={styles.memberRow} key={member.id}>
                    <div className={styles.identity}><span className={styles.avatar} aria-hidden="true">{(member.name || member.email).slice(0, 1).toUpperCase()}</span><span className={styles.identityText}><strong>{member.name || member.email}</strong><small>{member.email}</small><small>Joined {dateLabel(member.joinedAt)}</small></span></div>
                    <div className={styles.roleCell}>{member.canChangeRole && team.membership.role === "owner" ? <label className={styles.selectWrap}><span className={styles.srOnly}>Role for {member.name || member.email}</span><select value={roleDraft} onChange={(event) => setDraftRoles((previous) => ({ ...previous, [member.id]: event.target.value as EditableRole }))} disabled={!!operation}><option value="member">Member</option><option value="admin">Admin</option></select></label> : <span className={styles.rolePill}>{roleLabel(member.role)}</span>}</div>
                    <div className={styles.rowActions}>{member.canChangeRole && team.membership.role === "owner" && <button type="button" className={styles.textButton} disabled={!!operation || roleDraft === member.role} onClick={() => openConfirmation({ kind: "role", member, role: roleDraft })}>Save role</button>}{member.canRemove && <button type="button" className={styles.dangerButton} disabled={!!operation} onClick={() => openConfirmation({ kind: "remove", member })}>Remove</button>}{(!member.canChangeRole || team.membership.role !== "owner") && !member.canRemove && <span className={styles.noActions}>—</span>}</div>
                  </div>;
                })}
              </div>
            </section>

            <div className={styles.sideStack}>
              <section className={styles.card} aria-labelledby="invite-title">
                <div className={styles.cardHeader}><span className={styles.cardIcon}><Icon name="arrow" /></span><div><h2 id="invite-title">Invite a teammate</h2><p>Generate a link for one person to join.</p></div></div>
                {team.permissions.inviteRoles.length === 0 ? <div className={styles.permissionNote}><Icon name="lock" /><span>Only workspace owners and admins can create invitations.</span></div> : (
                  <form onSubmit={(event) => void createInvitation(event)}>
                    <label className={styles.label} htmlFor="invite-email">Email address</label>
                    <input id="invite-email" className={styles.input} type="email" autoComplete="off" placeholder="teammate@company.com" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} required disabled={!!operation} />
                    <label className={styles.label} htmlFor="invite-role">Workspace role</label>
                    <select id="invite-role" className={styles.input} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as EditableRole)} disabled={!!operation}>{team.permissions.inviteRoles.map((role) => <option value={role} key={role}>{roleLabel(role)}</option>)}</select>
                    <p className={styles.helper}>Links expire after 7 days. You will share the link yourself.</p>
                    <button className={styles.primaryButton} type="submit" disabled={!!operation}>{operation === "invite" ? "Creating…" : "Create invitation link"}</button>
                  </form>
                )}
              </section>

              <section className={styles.card} aria-labelledby="switch-title">
                <div className={styles.cardHeader}><span className={styles.cardIcon}><Icon name="globe" /></span><div><h2 id="switch-title">Your workspaces</h2><p>Switch the active workspace for this dashboard.</p></div></div>
                {workspacesLoading && <p className={styles.subtle} role="status">Loading workspaces…</p>}
                {!workspacesLoading && workspacesError && <div className={styles.inlineError} role="alert">{workspacesError}<button type="button" className={styles.textButton} onClick={reloadWorkspaces}>Try again</button></div>}
                {!workspacesLoading && workspaces && <div className={styles.workspaceList}>{workspaces.workspaces.length === 0 && <p className={styles.subtle}>No workspaces available.</p>}{workspaces.workspaces.map((workspace) => <div className={styles.workspaceRow} key={workspace.id}><span className={styles.workspaceGlyph} aria-hidden="true">{workspace.name.slice(0, 1).toUpperCase()}</span><span className={styles.workspaceText}><strong>{workspace.name}</strong><small>{roleLabel(workspace.role)} · {workspace.slug}</small></span>{workspace.id === workspaces.activeWorkspaceId ? <span className={styles.activePill}>Active</span> : <button className={styles.textButton} type="button" disabled={!!operation} onClick={() => void switchWorkspace(workspace.id)}>{operation === "switch" ? "Switching…" : "Switch"}</button>}</div>)}</div>}
              </section>
            </div>
          </div>

          {team.permissions.inviteRoles.length > 0 && <section className={styles.card} aria-labelledby="invitations-title"><div className={styles.cardHeader}><span className={styles.cardIcon}><Icon name="arrow" /></span><div><h2 id="invitations-title">Invitations</h2><p>Recent links and their current status.</p></div><span className={styles.count}>{team.invitations.length}</span></div><div className={styles.inviteList}><div className={styles.inviteColumns} aria-hidden="true"><span>Email</span><span>Role</span><span>Status & expiry</span><span>Action</span></div>{team.invitations.length === 0 && <p className={styles.empty}>No invitations yet. Create a link to invite a teammate.</p>}{team.invitations.map((invite) => <div className={styles.inviteRow} key={invite.id}><strong>{invite.email}</strong><span>{roleLabel(invite.role)}</span><span><span className={invite.status === "pending" ? styles.pendingPill : styles.statusPill}>{invite.status}</span><small>{invite.status === "pending" ? `Expires ${dateLabel(invite.expiresAt)}` : `Created ${dateLabel(invite.createdAt)}`}</small></span><span>{invite.canRevoke && invite.status === "pending" ? <button className={styles.dangerButton} type="button" disabled={!!operation} onClick={() => openConfirmation({ kind: "revoke", invitation: invite })}>Revoke</button> : <span className={styles.noActions}>—</span>}</span></div>)}</div></section>}

          {confirmation && <div className={styles.confirmPanel} role="alertdialog" aria-modal="false" aria-labelledby="confirm-title" aria-describedby="confirm-description"><div><strong id="confirm-title">{confirmation.kind === "role" ? "Change member role?" : confirmation.kind === "remove" ? "Remove member?" : "Revoke invitation?"}</strong><p id="confirm-description">{confirmation.kind === "role" ? `Change ${confirmation.member.name || confirmation.member.email} to ${roleLabel(confirmation.role)}?` : confirmation.kind === "remove" ? `Remove ${confirmation.member.name || confirmation.member.email} from this workspace? They will lose access.` : `Revoke the invitation for ${confirmation.invitation.email}? The link will stop working.`}</p></div><div className={styles.confirmActions}><button type="button" className={styles.secondaryButton} disabled={!!operation} ref={cancelConfirmationRef} onClick={closeConfirmation}>Cancel</button><button type="button" className={confirmation.kind === "role" ? styles.primaryButton : styles.dangerFill} disabled={!!operation} onClick={() => void confirmAction()}>{operation ? "Working…" : confirmation.kind === "role" ? "Change role" : confirmation.kind === "remove" ? "Remove member" : "Revoke link"}</button></div></div>}
        </>
      )}
    </div>
  );
}
