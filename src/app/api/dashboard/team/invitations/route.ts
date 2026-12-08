import { NextResponse } from "next/server";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

type InvitationRow = {
  id: string;
  email: string;
  role: string;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_by_name: string;
};

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const actorRow = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];
  if (!actorRow.length || !["owner", "admin"].includes(actorRow[0].role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const invitations = (await db.query(
    `SELECT i.id, i.email, i.role, i.created_at, i.expires_at, i.accepted_at, i.revoked_at, u.name AS created_by_name
     FROM chatbot_workspace_invitations i
     JOIN chatbot_users u ON u.id = i.created_by
     WHERE i.workspace_id = $1
     ORDER BY i.created_at DESC
     LIMIT 50`,
    [session.workspaceId],
  )) as InvitationRow[];

  return NextResponse.json({
    invitations: invitations.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      createdAt: inv.created_at,
      expiresAt: inv.expires_at,
      acceptedAt: inv.accepted_at,
      revokedAt: inv.revoked_at,
      invitedBy: inv.created_by_name,
      status: inv.accepted_at ? "accepted" : inv.revoked_at ? "revoked"
        : new Date(inv.expires_at) < new Date() ? "expired" : "pending",
    })),
  }, { headers: { "Cache-Control": "no-store" } });
}

const InviteSchema = z.strictObject({
  email: z.string().email().transform((v) => v.toLowerCase()),
  role: z.enum(["admin", "member"]),
});

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const actorRow = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];
  if (!actorRow.length || !["owner", "admin"].includes(actorRow[0].role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: z.infer<typeof InviteSchema>;
  try {
    body = InviteSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const existing = (await db.query(
    "SELECT m.user_id FROM chatbot_workspace_members m JOIN chatbot_users u ON u.id = m.user_id WHERE u.email = $1 AND m.workspace_id = $2",
    [body.email, session.workspaceId],
  )) as { user_id: string }[];
  if (existing.length) {
    return NextResponse.json({ error: "User is already a workspace member" }, { status: 409 });
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  try {
    await db.query(
      `WITH created AS (
         INSERT INTO chatbot_workspace_invitations (workspace_id, email, role, token_hash, created_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, workspace_id
       ), activity AS (
         INSERT INTO chatbot_workspace_activity
           (workspace_id, actor_user_id, action, resource_type, resource_id, details)
         SELECT workspace_id, $5, 'team.invitation.issued', 'invitation', id, '{}'::jsonb
         FROM created
         RETURNING id
       )
       SELECT id FROM created`,
      [session.workspaceId, body.email, body.role, tokenHash, session.userId, expiresAt.toISOString()],
    );
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes("chatbot_workspace_invitations_pending_email_idx")) {
      return NextResponse.json({ error: "A pending invitation already exists for this email" }, { status: 409 });
    }
    throw err;
  }

  return NextResponse.json({
    invited: true,
    inviteUrl: new URL(`/invite/${token}`, request.url).toString(),
    expiresAt: expiresAt.toISOString(),
  });
}

const RevokeSchema = z.strictObject({
  invitationId: z.string().uuid(),
});

export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const actorRow = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];
  if (!actorRow.length || !["owner", "admin"].includes(actorRow[0].role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: z.infer<typeof RevokeSchema>;
  try {
    body = RevokeSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const result = (await db.query(
    `WITH revoked AS (
       UPDATE chatbot_workspace_invitations
       SET revoked_at = clock_timestamp()
       WHERE id = $1 AND workspace_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL
       RETURNING id, workspace_id
     ), activity AS (
       INSERT INTO chatbot_workspace_activity
         (workspace_id, actor_user_id, action, resource_type, resource_id, details)
       SELECT workspace_id, $3, 'team.invitation.revoked', 'invitation', id, '{}'::jsonb
       FROM revoked
       RETURNING id
     )
     SELECT id FROM revoked`,
    [body.invitationId, session.workspaceId, session.userId],
  )) as { id: string }[];

  if (!result.length) {
    return NextResponse.json({ error: "Invitation not found or already used" }, { status: 404 });
  }

  return NextResponse.json({ revoked: true });
}

