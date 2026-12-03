import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";
import { createInvitationToken, invitationStatus, invitationTokenHash, type InvitationRole } from "./invitations";

export type TeamRole = "owner" | "admin" | "member";
type ActorRow = { role: TeamRole; workspace_id: string; workspace_name: string };
type MemberRow = { id: string; name: string; email: string; role: TeamRole; joined_at: string };
type InviteRow = {
  id: string; email: string; role: InvitationRole; created_at: string; expires_at: string;
  accepted_at: string | null; revoked_at: string | null;
};

export async function teamActor(workspaceId: string, userId: string): Promise<ActorRow | null> {
  const rows = await getSqlExecutor().query(
    "SELECT m.role, w.id AS workspace_id, w.name AS workspace_name FROM chatbot_workspace_members m JOIN chatbot_workspaces w ON w.id = m.workspace_id WHERE m.workspace_id = $1 AND m.user_id = $2 LIMIT 1",
    [workspaceId, userId],
  ) as ActorRow[];
  return rows[0] ?? null;
}

export function inviteRolesFor(role: TeamRole): InvitationRole[] {
  if (role === "owner") return ["admin", "member"];
  if (role === "admin") return ["member"];
  return [];
}

export async function listTeam(workspaceId: string, userId: string) {
  const actor = await teamActor(workspaceId, userId);
  if (!actor) return null;
  const db = getSqlExecutor();
  const memberRows = await db.query(
    [
      "SELECT u.id, u.name, u.email, m.role, m.created_at AS joined_at",
      "FROM chatbot_workspace_members m JOIN chatbot_users u ON u.id = m.user_id",
      "WHERE m.workspace_id = $1",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = $1 AND actor.user_id = $2)",
      "ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.created_at ASC, u.id ASC",
      "LIMIT 200",
    ].join("\n"),
    [workspaceId, userId],
  ) as MemberRow[];
  const inviteRows = actor.role === "member" ? [] : await db.query(
    [
      "SELECT i.id, i.email, i.role, i.created_at, i.expires_at, i.accepted_at, i.revoked_at",
      "FROM chatbot_workspace_invitations i",
      "WHERE i.workspace_id = $1",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = $1 AND actor.user_id = $2 AND actor.role IN ('owner','admin'))",
      "ORDER BY i.created_at DESC, i.id DESC LIMIT 50",
    ].join("\n"),
    [workspaceId, userId],
  ) as InviteRow[];

  return {
    workspace: { id: actor.workspace_id, name: actor.workspace_name },
    membership: { role: actor.role },
    permissions: { inviteRoles: inviteRolesFor(actor.role) },
    members: memberRows.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      joinedAt: member.joined_at,
      canChangeRole: actor.role === "owner" && member.role !== "owner" && member.id !== userId,
      canRemove: member.id !== userId && member.role !== "owner"
        && (actor.role === "owner" || (actor.role === "admin" && member.role === "member")),
    })),
    invitations: inviteRows.map((invite) => {
      const status = invitationStatus(invite);
      return {
        id: invite.id,
        email: invite.email,
        role: invite.role,
        expiresAt: invite.expires_at,
        createdAt: invite.created_at,
        status,
        canRevoke: (status === "pending" || status === "expired")
          && (actor.role === "owner" || invite.role === "member"),
      };
    }),
  };
}

export async function createTeamInvitation(
  workspaceId: string,
  userId: string,
  email: string,
  role: InvitationRole,
): Promise<{ invitation: { id: string; email: string; role: InvitationRole; expiresAt: string; createdAt: string; status: "pending"; canRevoke: true }; token: string } | null> {
  const token = createInvitationToken();
  const hash = invitationTokenHash(token);
  const rows = await getSqlExecutor().query(
    [
      "WITH changed AS (",
      "INSERT INTO chatbot_workspace_invitations (workspace_id, email, role, token_hash, created_by, expires_at)",
      "SELECT $1, $3, $4, $5, $2, now() + interval '7 days'",
      "FROM chatbot_workspace_members actor",
      "WHERE actor.workspace_id = $1 AND actor.user_id = $2",
      "AND (actor.role = 'owner' OR (actor.role = 'admin' AND $4 = 'member'))",
      "AND NOT EXISTS (",
      " SELECT 1 FROM chatbot_workspace_members m JOIN chatbot_users u ON u.id = m.user_id",
      " WHERE m.workspace_id = $1 AND lower(u.email) = $3",
      ")",
      "ON CONFLICT (workspace_id, email) WHERE accepted_at IS NULL AND revoked_at IS NULL",
      "DO UPDATE SET role = EXCLUDED.role, token_hash = EXCLUDED.token_hash,",
      "  created_by = EXCLUDED.created_by, created_at = now(),",
      "  expires_at = now() + interval '7 days'",
      "WHERE EXISTS (",
      " SELECT 1 FROM chatbot_workspace_members actor",
      " WHERE actor.workspace_id = $1 AND actor.user_id = $2",
      " AND (actor.role = 'owner' OR (actor.role = 'admin' AND chatbot_workspace_invitations.role = 'member' AND $4 = 'member'))",
      ")",
      "AND NOT EXISTS (SELECT 1 FROM chatbot_workspace_members m JOIN chatbot_users u ON u.id = m.user_id",
      " WHERE m.workspace_id = $1 AND lower(u.email) = $3)",
      "RETURNING id, email, role, created_at, expires_at",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT $1, $2, 'team.invitation.issued', 'invitation', changed.id, jsonb_build_object('toRole', changed.role)",
      "FROM changed RETURNING id",
      ")",
      "SELECT changed.id, changed.email, changed.role, changed.created_at, changed.expires_at",
      "FROM changed JOIN logged ON true",
    ].join("\n"),
    [workspaceId, userId, email, role, hash],
  ) as Array<{ id: string; email: string; role: InvitationRole; created_at: string; expires_at: string }>;
  if (!rows[0]) return null;
  const row = rows[0];
  return {
    invitation: { id: row.id, email: row.email, role: row.role, createdAt: row.created_at, expiresAt: row.expires_at, status: "pending", canRevoke: true },
    token,
  };
}

export async function revokeTeamInvitation(workspaceId: string, actorId: string, inviteId: string): Promise<boolean> {
  const rows = await getSqlExecutor().query(
    [
      "WITH changed AS (",
      "UPDATE chatbot_workspace_invitations i SET revoked_at = now()",
      "WHERE i.id = $1 AND i.workspace_id = $2 AND i.accepted_at IS NULL AND i.revoked_at IS NULL",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor",
      " WHERE actor.user_id = $3 AND actor.workspace_id = $2",
      " AND (actor.role = 'owner' OR (actor.role = 'admin' AND i.role = 'member')))",
      "RETURNING i.id",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id)",
      "SELECT $2, $3, 'team.invitation.revoked', 'invitation', changed.id FROM changed RETURNING id",
      ")",
      "SELECT changed.id FROM changed JOIN logged ON true",
    ].join("\n"),
    [inviteId, workspaceId, actorId],
  );
  return rows.length > 0;
}

export async function changeTeamMemberRole(
  workspaceId: string,
  actorId: string,
  targetId: string,
  role: InvitationRole,
): Promise<{ id: string; name: string; email: string; role: TeamRole; joinedAt: string; canChangeRole: true; canRemove: true } | null> {
  const rows = await getSqlExecutor().query(
    [
      "WITH changed AS (",
      "UPDATE chatbot_workspace_members target SET role = $4,",
      "token_epoch = CASE WHEN $4 = 'member' THEN gen_random_uuid() ELSE target.token_epoch END",
      "FROM chatbot_workspace_members actor, chatbot_users u",
      "WHERE target.workspace_id = $1 AND target.user_id = $3",
      "AND actor.workspace_id = $1 AND actor.user_id = $2 AND actor.role = 'owner'",
      "AND target.role <> 'owner' AND target.user_id <> $2 AND u.id = target.user_id",
      "AND target.role IS DISTINCT FROM $4",
      "RETURNING target.user_id AS id, u.name, u.email, target.role, target.created_at AS joined_at",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT $1, $2, 'team.member.role_changed', 'member', changed.id, jsonb_build_object('toRole', changed.role)",
      "FROM changed RETURNING id",
      "), revoked_tokens AS (",
      "UPDATE chatbot_workspace_tokens token SET revoked_at = clock_timestamp()",
      "WHERE token.workspace_id = $1 AND token.created_by = $3 AND token.revoked_at IS NULL",
      "AND EXISTS (SELECT 1 FROM changed WHERE role = 'member')",
      "RETURNING token.id",
      "), logged_tokens AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id)",
      "SELECT $1, $2, 'api_key.revoked', 'workspace_token', revoked_tokens.id",
      "FROM revoked_tokens RETURNING id",
      ")",
      "SELECT changed.id, changed.name, changed.email, changed.role, changed.joined_at",
      "FROM changed JOIN logged ON true",
      "CROSS JOIN (SELECT count(*) FROM logged_tokens) token_events",
    ].join("\n"),
    [workspaceId, actorId, targetId, role],
  ) as MemberRow[];
  let row = rows[0];
  if (!row) {
    // Saving an existing role is an authorized no-op, not an activity event.
    const unchanged = await getSqlExecutor().query(
      [
        "SELECT target.user_id AS id, u.name, u.email, target.role, target.created_at AS joined_at",
        "FROM chatbot_workspace_members target JOIN chatbot_users u ON u.id = target.user_id",
        "JOIN chatbot_workspace_members actor ON actor.workspace_id = target.workspace_id",
        "WHERE target.workspace_id = $1 AND target.user_id = $3",
        "AND actor.user_id = $2 AND actor.role = 'owner'",
        "AND target.role = $4 AND target.role <> 'owner' AND target.user_id <> $2 LIMIT 1",
      ].join("\n"),
      [workspaceId, actorId, targetId, role],
    ) as MemberRow[];
    row = unchanged[0];
  }
  if (!row) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role, joinedAt: row.joined_at, canChangeRole: true, canRemove: true };
}

export async function removeTeamMember(workspaceId: string, actorId: string, targetId: string): Promise<boolean> {
  const rows = await getSqlExecutor().query(
    [
      "WITH changed AS (",
      "DELETE FROM chatbot_workspace_members target USING chatbot_workspace_members actor",
      "WHERE target.workspace_id = $1 AND target.user_id = $3",
      "AND actor.workspace_id = $1 AND actor.user_id = $2",
      "AND target.role <> 'owner' AND target.user_id <> $2",
      "AND (actor.role = 'owner' OR (actor.role = 'admin' AND target.role = 'member'))",
      "RETURNING target.user_id",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id)",
      "SELECT $1, $2, 'team.member.removed', 'member', changed.user_id FROM changed RETURNING id",
      "), revoked_tokens AS (",
      "UPDATE chatbot_workspace_tokens token SET revoked_at = clock_timestamp()",
      "WHERE token.workspace_id = $1 AND token.created_by = $3 AND token.revoked_at IS NULL",
      "AND EXISTS (SELECT 1 FROM changed)",
      "RETURNING token.id",
      "), logged_tokens AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id)",
      "SELECT $1, $2, 'api_key.revoked', 'workspace_token', revoked_tokens.id",
      "FROM revoked_tokens RETURNING id",
      ")",
      "SELECT changed.user_id FROM changed JOIN logged ON true",
      "CROSS JOIN (SELECT count(*) FROM logged_tokens) token_events",
    ].join("\n"),
    [workspaceId, actorId, targetId],
  );
  return rows.length > 0;
}
