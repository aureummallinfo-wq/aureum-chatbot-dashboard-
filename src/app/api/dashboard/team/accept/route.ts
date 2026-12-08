import { NextResponse } from "next/server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { getSqlExecutor } from "@/lib/db/neon";
import { hashPassword } from "@/lib/auth/password";
import { createSession, getSession } from "@/lib/auth/session";
import { findUserByEmail } from "@/lib/auth/db";
import { rateLimitByIp } from "@/lib/http/rate-limit";

export const dynamic = "force-dynamic";

const AcceptSchema = z.strictObject({
  token: z.string().min(32).max(128),
  name: z.string().trim().min(2).max(80).optional(),
  password: z.string().min(8).max(128).optional(),
});

type Invitation = {
  id: string;
  workspace_id: string;
  email: string;
  role: "admin" | "member";
  expires_at: string;
  workspace_name: string;
};

export async function POST(request: Request) {
  const rl = rateLimitByIp(request, "invite_accept", 10);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
  }

  let body: z.infer<typeof AcceptSchema>;
  try {
    body = AcceptSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const db = getSqlExecutor();
  const tokenHash = createHash("sha256").update(body.token).digest("hex");
  const invitations = (await db.query(
    `SELECT i.id, i.workspace_id, i.email, i.role, i.expires_at, w.name AS workspace_name
     FROM chatbot_workspace_invitations i
     JOIN chatbot_workspaces w ON w.id = i.workspace_id
     WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL
     LIMIT 1`,
    [tokenHash],
  )) as Invitation[];

  if (!invitations.length) {
    return NextResponse.json({ error: "Invitation not found or already used" }, { status: 404 });
  }

  const invitation = invitations[0];
  if (new Date(invitation.expires_at).getTime() <= Date.now()) {
    return NextResponse.json({ error: "This invitation has expired" }, { status: 410 });
  }

  const existingUser = await findUserByEmail(invitation.email);
  const currentSession = await getSession();

  // An existing account must be authenticated before its membership is
  // changed. The invitation token is not a password-reset credential.
  if (existingUser && currentSession?.userId !== existingUser.id) {
    return NextResponse.json({
      needsAuthentication: true,
      email: invitation.email,
      workspaceName: invitation.workspace_name,
    });
  }

  if (existingUser) {
    const rows = (await db.query(
      `WITH claimed AS (
         UPDATE chatbot_workspace_invitations i
         SET accepted_at = clock_timestamp()
         WHERE i.id = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL
           AND i.expires_at > clock_timestamp()
           AND NOT EXISTS (
             SELECT 1 FROM chatbot_workspace_members m
             WHERE m.user_id = $2 AND m.workspace_id = i.workspace_id
           )
         RETURNING i.id, i.workspace_id, i.role
       ), member AS (
         INSERT INTO chatbot_workspace_members (user_id, workspace_id, role)
         SELECT $2, workspace_id, role FROM claimed
         RETURNING user_id, workspace_id
       ), activity AS (
         INSERT INTO chatbot_workspace_activity
           (workspace_id, actor_user_id, action, resource_type, resource_id, details)
         SELECT workspace_id, $2, 'team.invitation.accepted', 'invitation', id, '{}'::jsonb
         FROM claimed
         RETURNING id
       )
       UPDATE chatbot_users u
       SET workspace_id = c.workspace_id
       FROM claimed c
       WHERE u.id = $2
       RETURNING c.workspace_id, c.role, c.id`,
      [invitation.id, existingUser.id],
    )) as Array<{ workspace_id: string; role: string; id: string }>;

    if (!rows.length) {
      return NextResponse.json({ error: "You are already a member of this workspace or the invitation is no longer available" }, { status: 409 });
    }

    await createSession(existingUser.id, rows[0].role, rows[0].workspace_id);
    return NextResponse.json({ accepted: true, workspaceName: invitation.workspace_name, isNewUser: false });
  }

  if (!body.name || !body.password) {
    return NextResponse.json({
      needsRegistration: true,
      email: invitation.email,
      workspaceName: invitation.workspace_name,
      role: invitation.role,
    });
  }

  if (currentSession) {
    return NextResponse.json({
      error: "Sign out before creating the invited account, then open the invitation again.",
    }, { status: 409 });
  }

  const passwordHash = await hashPassword(body.password);
  let rows: Array<{ id: string; workspace_id: string; role: string; user_id: string }>;
  try {
    rows = (await db.query(
      `WITH claimed AS (
         UPDATE chatbot_workspace_invitations i
         SET accepted_at = clock_timestamp()
         WHERE i.id = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL
           AND i.expires_at > clock_timestamp()
         RETURNING i.id, i.workspace_id, i.email, i.role
       ), created_user AS (
         INSERT INTO chatbot_users (name, email, password_hash, workspace_id)
         SELECT $2, email, $3, workspace_id FROM claimed
         RETURNING id, workspace_id
       ), member AS (
         INSERT INTO chatbot_workspace_members (user_id, workspace_id, role)
         SELECT u.id, c.workspace_id, c.role
         FROM created_user u JOIN claimed c ON c.workspace_id = u.workspace_id
         RETURNING user_id, workspace_id
       ), activity AS (
         INSERT INTO chatbot_workspace_activity
           (workspace_id, actor_user_id, action, resource_type, resource_id, details)
         SELECT c.workspace_id, u.id, 'team.invitation.accepted', 'invitation', c.id, '{}'::jsonb
         FROM claimed c JOIN created_user u ON u.workspace_id = c.workspace_id
         RETURNING id
       )
       SELECT c.id, c.workspace_id, c.role, u.id AS user_id
       FROM claimed c JOIN created_user u ON u.workspace_id = c.workspace_id
       JOIN member m ON m.user_id = u.id`,
      [invitation.id, body.name, passwordHash],
    )) as typeof rows;
  } catch (cause) {
    if (cause instanceof Error && /duplicate|unique/i.test(cause.message)) {
      return NextResponse.json({ error: "An account with this invitation email already exists. Sign in and open the invitation again." }, { status: 409 });
    }
    throw cause;
  }

  if (!rows.length) {
    return NextResponse.json({ error: "Invitation not found or already used" }, { status: 409 });
  }

  await createSession(rows[0].user_id, rows[0].role, rows[0].workspace_id);
  return NextResponse.json({ accepted: true, workspaceName: invitation.workspace_name, isNewUser: true });
}

