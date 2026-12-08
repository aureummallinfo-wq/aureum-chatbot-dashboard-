"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-primitives";
import { DashboardSkeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import styles from "./team.module.css";

type Member = {
  userId: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  joinedAt: string;
};

type Invitation = {
  id: string;
  email: string;
  role: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  invitedBy: string;
  status: "pending" | "accepted" | "revoked" | "expired";
};

type MembersResponse = {
  members: Member[];
  currentUserId: string;
  currentRole: string;
};

export function TeamDashboard() {
  const [members, setMembers] = useState<Member[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [currentRole, setCurrentRole] = useState("");
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const toast = useToast();
  const canManage = currentRole === "owner" || currentRole === "admin";

  const loadData = useCallback(async () => {
    try {
      const [membersRes, invitationsRes] = await Promise.all([
        fetch("/api/dashboard/team/members"),
        canManage || !currentRole ? fetch("/api/dashboard/team/invitations") : null,
      ]);

      if (membersRes.ok) {
        const data = (await membersRes.json()) as MembersResponse;
        setMembers(data.members);
        setCurrentUserId(data.currentUserId);
        setCurrentRole(data.currentRole);
      } else if (membersRes.status === 401) {
        setError("Your session expired. Please sign in again.");
        return;
      }

      if (invitationsRes?.ok) {
        const data = (await invitationsRes.json()) as { invitations: Invitation[] };
        setInvitations(data.invitations);
      }
    } catch {
      setError("Failed to load team data.");
    } finally {
      setLoading(false);
    }
  }, [canManage, currentRole]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadData(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setInviteResult("");
    setInviteLink("");
    try {
      const res = await fetch("/api/dashboard/team/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      const data = await res.json();
      if (res.ok) {
        setInviteResult(`Invitation created for ${inviteEmail}. Copy the secure link below and send it to them.`);
        setInviteLink(typeof data.inviteUrl === "string" ? data.inviteUrl : "");
        setInviteEmail("");
        void loadData();
      } else {
        setInviteResult(data.error || "Failed to send invitation.");
      }
    } catch {
      setInviteResult("Failed to send invitation.");
    } finally {
      setInviting(false);
    }
  }

  async function handleChangeRole(userId: string, newRole: "admin" | "member") {
    setActionLoading(userId);
    try {
      const res = await fetch("/api/dashboard/team/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role: newRole }),
      });
      if (res.ok) { toast("Role updated"); void loadData(); }
      else { const msg = (await res.json().catch(() => ({}))).error || "Could not change this member's role."; toast(msg, "error"); }
    } finally {
      setActionLoading(null);
    }
  }

  async function handleRemoveMember(userId: string, name: string) {
    if (!confirm(`Remove ${name} from this workspace?`)) return;
    setActionLoading(userId);
    try {
      const res = await fetch("/api/dashboard/team/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) { toast("Member removed"); void loadData(); }
      else { const msg = (await res.json().catch(() => ({}))).error || "Could not remove this member."; toast(msg, "error"); }
    } finally {
      setActionLoading(null);
    }
  }

  async function handleRevokeInvitation(invitationId: string) {
    setActionLoading(invitationId);
    try {
      const res = await fetch("/api/dashboard/team/invitations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId }),
      });
      if (res.ok) { toast("Invitation revoked"); void loadData(); }
      else { const msg = (await res.json().catch(() => ({}))).error || "Could not revoke this invitation."; toast(msg, "error"); }
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return (
      <section className="pageHero">
        <div className="pageHeroCopy">
          <PageEyebrow>Settings</PageEyebrow>
          <h1>Team</h1>
        </div>
        <DashboardSkeleton cards={3} />
      </section>
    );
  }

  if (error) {
    return (
      <section className="pageHero">
        <div className="pageHeroCopy">
          <PageEyebrow>Settings</PageEyebrow>
          <h1>Team</h1>
          <p className={styles.errorText}>{error}</p>
        </div>
      </section>
    );
  }

  const pendingInvitations = invitations.filter((inv) => inv.status === "pending");

  return (
    <>
      <section className="pageHero">
        <div className="pageHeroCopy">
          <PageEyebrow>Settings</PageEyebrow>
          <h1>Team</h1>
          <p>Manage who has access to this workspace and their permissions.</p>
        </div>
        <div className="pageHeroActions">
          <span className="statusBadge statusSuccess">
            <span />{members.length} member{members.length !== 1 ? "s" : ""}
          </span>
        </div>
      </section>

      <section className="contentSection" aria-labelledby="team-members-heading">
        <SectionHeading
          eyebrow="Members"
          title="Workspace members"
          description="People who can access this workspace."
          headingId="team-members-heading"
        />
        <div className={styles.memberList}>
          {members.map((member) => (
            <article className={styles.memberCard} key={member.userId}>
              <div className={styles.memberIdentity}>
                <span className={styles.memberAvatar}>
                  {member.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
                </span>
                <div>
                  <strong>{member.name}</strong>
                  {member.userId === currentUserId && <span className={styles.youBadge}>You</span>}
                  <span className={styles.memberEmail}>{member.email}</span>
                </div>
              </div>
              <div className={styles.memberActions}>
                <span className={`statusBadge ${member.role === "owner" ? "statusSuccess" : ""}`}>
                  <span />{member.role}
                </span>
                {canManage && member.userId !== currentUserId && member.role !== "owner" && (
                  <>
                    <select
                      className={styles.roleSelect}
                      value={member.role}
                      onChange={(e) => handleChangeRole(member.userId, e.target.value as "admin" | "member")}
                      disabled={actionLoading === member.userId}
                    >
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                    </select>
                    <button
                      className={styles.removeBtn}
                      onClick={() => handleRemoveMember(member.userId, member.name)}
                      disabled={actionLoading === member.userId}
                      title="Remove member"
                    >
                      <Icon name="lock" size={14} /> Remove
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {canManage && (
        <section className="contentSection" aria-labelledby="team-invite-heading">
          <SectionHeading
            eyebrow="Invite"
            title="Invite team member"
            description="Send an invitation to add someone to this workspace."
            headingId="team-invite-heading"
          />
          <form className={styles.inviteForm} onSubmit={handleInvite}>
            <input
              className={styles.inviteInput}
              type="email"
              placeholder="colleague@company.com"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
            <select
              className={styles.roleSelect}
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as "admin" | "member")}
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button className={styles.inviteBtn} type="submit" disabled={inviting}>
              {inviting ? "Sending..." : "Send Invite"}
            </button>
          </form>
          {inviteResult && <p className={styles.inviteResult}>{inviteResult}</p>}
          {inviteLink && (
            <div className={styles.inviteLinkRow}>
              <input className={styles.inviteInput} value={inviteLink} readOnly aria-label="Invitation link" />
              <button
                className={styles.inviteBtn}
                type="button"
                onClick={() => { void navigator.clipboard?.writeText(inviteLink); }}
              >
                Copy link
              </button>
            </div>
          )}
        </section>
      )}

      {canManage && invitations.length > 0 && (
        <section className="contentSection" aria-labelledby="team-invitations-heading">
          <SectionHeading
            eyebrow="Invitations"
            title="Sent invitations"
            description={`${pendingInvitations.length} pending invitation${pendingInvitations.length !== 1 ? "s" : ""}`}
            headingId="team-invitations-heading"
          />
          <div className={styles.memberList}>
            {invitations.map((inv) => (
              <article className={styles.memberCard} key={inv.id}>
                <div className={styles.memberIdentity}>
                  <span className={`${styles.memberAvatar} ${styles.inviteAvatar}`}>
                    <Icon name="bell" size={16} />
                  </span>
                  <div>
                    <strong>{inv.email}</strong>
                    <span className={styles.memberEmail}>Invited by {inv.invitedBy} as {inv.role}</span>
                  </div>
                </div>
                <div className={styles.memberActions}>
                  <span className={`statusBadge ${
                    inv.status === "pending" ? "statusWarning"
                      : inv.status === "accepted" ? "statusSuccess" : ""
                  }`}>
                    <span />{inv.status}
                  </span>
                  {inv.status === "pending" && (
                    <button
                      className={styles.removeBtn}
                      onClick={() => handleRevokeInvitation(inv.id)}
                      disabled={actionLoading === inv.id}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

