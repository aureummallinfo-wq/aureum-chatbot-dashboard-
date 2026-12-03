import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { getSqlExecutor } from "@/lib/db/neon";

export type InvitationRole = "admin" | "member";
export type InvitationStatus = "pending" | "expired" | "revoked" | "accepted";
export type InvitationAcceptance =
  | { ok: true; userId: string; workspaceId: string; role: InvitationRole }
  | { ok: false; reason: "invalid" | "expired" | "revoked" | "accepted" | "email_mismatch" | "already_member" | "account_exists" };

type InvitationRow = {
  id: string;
  workspace_id: string;
  workspace_name: string;
  email: string;
  role: InvitationRole;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
};

const TOKEN_PATTERN = /^aui_[A-Za-z0-9_-]{43}$/;

export function createInvitationToken() {
  return "aui_" + randomBytes(32).toString("base64url");
}

export function invitationTokenHash(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function invitationStatus(row: Pick<InvitationRow, "expires_at" | "accepted_at" | "revoked_at">): InvitationStatus {
  if (row.accepted_at) return "accepted";
  if (row.revoked_at) return "revoked";
  return new Date(row.expires_at).getTime() <= Date.now() ? "expired" : "pending";
}

export async function getInvitationByToken(token: string): Promise<{
  workspace: { name: string };
  invitation: { email: string; role: InvitationRole; expiresAt: string; status: InvitationStatus };
} | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const rows = await getSqlExecutor().query(
    "SELECT i.id, i.workspace_id, w.name AS workspace_name, i.email, i.role, i.expires_at, i.accepted_at, i.revoked_at FROM chatbot_workspace_invitations i JOIN chatbot_workspaces w ON w.id = i.workspace_id WHERE i.token_hash = $1 LIMIT 1",
    [invitationTokenHash(token)],
  ) as InvitationRow[];
  const row = rows[0];
  if (!row) return null;
  return {
    workspace: { name: row.workspace_name },
    invitation: { email: row.email, role: row.role, expiresAt: row.expires_at, status: invitationStatus(row) },
  };
}

async function failureReason(token: string, email: string, userId?: string): Promise<InvitationAcceptance> {
  const preview = await getInvitationByToken(token);
  if (!preview) return { ok: false, reason: "invalid" };
  const status = preview.invitation.status;
  if (status !== "pending") return { ok: false, reason: status };
  if (preview.invitation.email !== email.toLowerCase()) return { ok: false, reason: "email_mismatch" };
  if (userId) {
    const rows = await getSqlExecutor().query(
      "SELECT 1 FROM chatbot_workspace_members m JOIN chatbot_workspace_invitations i ON i.workspace_id = m.workspace_id WHERE m.user_id = $1 AND i.token_hash = $2 LIMIT 1",
      [userId, invitationTokenHash(token)],
    );
    if (rows.length) return { ok: false, reason: "already_member" };
  }
  return { ok: false, reason: userId ? "invalid" : "account_exists" };
}

export async function acceptInvitationForExistingUser(
  token: string,
  userId: string,
  email: string,
): Promise<InvitationAcceptance> {
  if (!TOKEN_PATTERN.test(token)) return { ok: false, reason: "invalid" };
  const normalizedEmail = email.trim().toLowerCase();
  try {
    const rows = await getSqlExecutor().query(
      [
        "WITH claimed AS (",
        "  UPDATE chatbot_workspace_invitations i SET accepted_at = now()",
        "  WHERE i.token_hash = $1 AND i.email = $3 AND i.accepted_at IS NULL",
        "    AND i.revoked_at IS NULL AND i.expires_at > now()",
        "    AND EXISTS (SELECT 1 FROM chatbot_users u WHERE u.id = $2 AND lower(u.email) = $3)",
        "    AND NOT EXISTS (SELECT 1 FROM chatbot_workspace_members m WHERE m.user_id = $2 AND m.workspace_id = i.workspace_id)",
        "  RETURNING i.id, i.workspace_id, i.role",
        "), member AS (",
        "  INSERT INTO chatbot_workspace_members (user_id, workspace_id, role)",
        "  SELECT $2, workspace_id, role FROM claimed",
        // A uniqueness race must abort the entire statement, including the claimed invitation.
        "  RETURNING user_id, workspace_id, role",
        "), active AS (",
        "  UPDATE chatbot_users u SET workspace_id = member.workspace_id",
        "  FROM member WHERE u.id = member.user_id RETURNING u.id",
        "), logged AS (",
        "  INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
        "  SELECT member.workspace_id, member.user_id, 'team.invitation.accepted', 'invitation', claimed.id,",
        "    jsonb_build_object('toRole', member.role)",
        "  FROM member JOIN claimed ON claimed.workspace_id = member.workspace_id RETURNING id",
        ")",
        "SELECT member.user_id, member.workspace_id, member.role",
        "FROM member JOIN active ON active.id = member.user_id JOIN logged ON true",
      ].join("\n"),
      [invitationTokenHash(token), userId, normalizedEmail],
    ) as Array<{ user_id: string; workspace_id: string; role: InvitationRole }>;
    if (!rows[0]) return failureReason(token, normalizedEmail, userId);
    return { ok: true, userId: rows[0].user_id, workspaceId: rows[0].workspace_id, role: rows[0].role };
  } catch (cause) {
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505") {
      return failureReason(token, normalizedEmail, userId);
    }
    throw cause;
  }
}

export async function acceptInvitationForNewUser(
  token: string,
  input: { name: string; email: string; passwordHash: string },
): Promise<InvitationAcceptance> {
  if (!TOKEN_PATTERN.test(token)) return { ok: false, reason: "invalid" };
  const email = input.email.trim().toLowerCase();
  try {
    const rows = await getSqlExecutor().query(
      [
        "WITH claimed AS (",
        "  UPDATE chatbot_workspace_invitations i SET accepted_at = now()",
        "  WHERE i.token_hash = $1 AND i.email = $3 AND i.accepted_at IS NULL",
        "    AND i.revoked_at IS NULL AND i.expires_at > now()",
        "    AND NOT EXISTS (SELECT 1 FROM chatbot_users u WHERE lower(u.email) = $3)",
        "  RETURNING i.id, i.workspace_id, i.role",
        "), created AS (",
        "  INSERT INTO chatbot_users (name, email, password_hash, role, workspace_id)",
        "  SELECT $2, $3, $4, 'member', claimed.workspace_id FROM claimed",
        "  RETURNING id, workspace_id",
        "), member AS (",
        "  INSERT INTO chatbot_workspace_members (user_id, workspace_id, role)",
        "  SELECT created.id, created.workspace_id, claimed.role FROM created CROSS JOIN claimed",
        "  RETURNING user_id, workspace_id, role",
        "), logged AS (",
        "  INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
        "  SELECT member.workspace_id, member.user_id, 'team.invitation.accepted', 'invitation', claimed.id,",
        "    jsonb_build_object('toRole', member.role)",
        "  FROM member JOIN claimed ON claimed.workspace_id = member.workspace_id RETURNING id",
        ")",
        "SELECT member.user_id, member.workspace_id, member.role FROM member JOIN logged ON true",
      ].join("\n"),
      [invitationTokenHash(token), input.name, email, input.passwordHash],
    ) as Array<{ user_id: string; workspace_id: string; role: InvitationRole }>;
    if (!rows[0]) return failureReason(token, email);
    return { ok: true, userId: rows[0].user_id, workspaceId: rows[0].workspace_id, role: rows[0].role };
  } catch (cause) {
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505") {
      return { ok: false, reason: "account_exists" };
    }
    throw cause;
  }
}
