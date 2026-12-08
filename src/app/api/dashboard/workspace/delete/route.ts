import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession, deleteSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

const DeleteSchema = z.strictObject({
  confirmName: z.string().min(1),
});

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const memberRows = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];

  if (memberRows[0]?.role !== "owner") {
    return NextResponse.json({ error: "Only the workspace owner can delete a workspace" }, { status: 403 });
  }

  let body: z.infer<typeof DeleteSchema>;
  try {
    body = DeleteSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const workspace = (await db.query(
    "SELECT name FROM chatbot_workspaces WHERE id = $1",
    [session.workspaceId],
  )) as { name: string }[];

  if (!workspace.length || workspace[0].name !== body.confirmName) {
    return NextResponse.json({ error: "Workspace name does not match. Please type the exact workspace name to confirm." }, { status: 400 });
  }

  await db.query(
    `WITH del_activity AS (
       DELETE FROM chatbot_workspace_activity WHERE workspace_id = $1
     ), del_invitations AS (
       DELETE FROM chatbot_workspace_invitations WHERE workspace_id = $1
     ), del_members AS (
       DELETE FROM chatbot_workspace_members WHERE workspace_id = $1
     ), del_widget_convos AS (
       DELETE FROM chatbot_widget_conversations WHERE workspace_id = $1
     ), del_channel_convos AS (
       DELETE FROM chatbot_channel_conversations WHERE workspace_id = $1
     ), clear_users AS (
       UPDATE chatbot_users SET workspace_id = NULL WHERE workspace_id = $1
     )
     DELETE FROM chatbot_workspaces WHERE id = $1`,
    [session.workspaceId],
  );

  await deleteSession();
  return NextResponse.json({ deleted: true });
}

