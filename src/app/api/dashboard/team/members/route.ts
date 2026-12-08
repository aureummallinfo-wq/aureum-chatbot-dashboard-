import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

type MemberRow = {
  user_id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  created_at: string;
};

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const memberCheck = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];
  if (!memberCheck.length) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const members = (await db.query(
    `SELECT m.user_id, u.name, u.email, m.role, m.created_at
     FROM chatbot_workspace_members m
     JOIN chatbot_users u ON u.id = m.user_id
     WHERE m.workspace_id = $1
     ORDER BY m.created_at`,
    [session.workspaceId],
  )) as MemberRow[];

  return NextResponse.json({
    members: members.map((m) => ({
      userId: m.user_id,
      name: m.name,
      email: m.email,
      role: m.role,
      joinedAt: m.created_at,
    })),
    currentUserId: session.userId,
    currentRole: memberCheck[0].role,
  }, { headers: { "Cache-Control": "no-store" } });
}

const UpdateRoleSchema = z.strictObject({
  userId: z.string().uuid(),
  role: z.enum(["admin", "member"]),
});

export async function PATCH(request: Request) {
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

  let body: z.infer<typeof UpdateRoleSchema>;
  try {
    body = UpdateRoleSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (body.userId === session.userId) {
    return NextResponse.json({ error: "Cannot change your own role" }, { status: 400 });
  }

  const targetRow = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [body.userId, session.workspaceId],
  )) as { role: string }[];
  if (!targetRow.length) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  if (targetRow[0].role === "owner") {
    return NextResponse.json({ error: "Cannot change the owner's role" }, { status: 403 });
  }

  const updated = (await db.query(
    `WITH changed AS (
       UPDATE chatbot_workspace_members
       SET role = $1
       WHERE user_id = $2 AND workspace_id = $3
       RETURNING user_id, workspace_id
     ), activity AS (
       INSERT INTO chatbot_workspace_activity
         (workspace_id, actor_user_id, action, resource_type, resource_id, details)
       SELECT workspace_id, $4, 'team.member.role_changed', 'member', user_id,
              jsonb_build_object('fromRole', $5::text, 'toRole', $1::text)
       FROM changed
       RETURNING id
     )
     SELECT user_id FROM changed`,
    [body.role, body.userId, session.workspaceId, session.userId, targetRow[0].role],
  )) as { user_id: string }[];
  if (!updated.length) return NextResponse.json({ error: "Member not found" }, { status: 404 });

  return NextResponse.json({ updated: true });
}

const RemoveMemberSchema = z.strictObject({
  userId: z.string().uuid(),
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

  let body: z.infer<typeof RemoveMemberSchema>;
  try {
    body = RemoveMemberSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (body.userId === session.userId) {
    return NextResponse.json({ error: "Cannot remove yourself" }, { status: 400 });
  }

  const targetRow = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [body.userId, session.workspaceId],
  )) as { role: string }[];
  if (!targetRow.length) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  if (targetRow[0].role === "owner") {
    return NextResponse.json({ error: "Cannot remove the workspace owner" }, { status: 403 });
  }

  const removed = (await db.query(
    `WITH deleted AS (
       DELETE FROM chatbot_workspace_members
       WHERE user_id = $1 AND workspace_id = $2
       RETURNING user_id, workspace_id
     ), activity AS (
       INSERT INTO chatbot_workspace_activity
         (workspace_id, actor_user_id, action, resource_type, resource_id, details)
       SELECT workspace_id, $3, 'team.member.removed', 'member', user_id, '{}'::jsonb
       FROM deleted
       RETURNING id
     )
     SELECT user_id FROM deleted`,
    [body.userId, session.workspaceId, session.userId],
  )) as { user_id: string }[];
  if (!removed.length) return NextResponse.json({ error: "Member not found" }, { status: 404 });

  return NextResponse.json({ removed: true });
}

