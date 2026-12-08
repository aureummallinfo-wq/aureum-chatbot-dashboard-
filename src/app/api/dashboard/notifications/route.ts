import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

const ACTION_TITLES: Record<string, string> = {
  "team.invitation.issued": "Invitation sent",
  "team.invitation.accepted": "New team member",
  "team.member.removed": "Member removed",
  "team.member.role_changed": "Role updated",
  "knowledge.document.ready": "Document processed",
  "knowledge.document.deleted": "Document removed",
  "widget.settings.updated": "Widget updated",
  "widget.prompt.updated": "Prompt updated",
  "api_key.created": "API key created",
  "api_key.revoked": "API key revoked",
};

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const rows = (await db.query(
    `SELECT id, action, resource_type, details, created_at
     FROM chatbot_workspace_activity
     WHERE workspace_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [session.workspaceId],
  )) as Array<{ id: string; action: string; resource_type: string; details: Record<string, unknown>; created_at: string }>;

  const now = Date.now();
  const notifications = rows.map((row) => {
    const ago = now - new Date(row.created_at).getTime();
    let time: string;
    if (ago < 60_000) time = "Just now";
    else if (ago < 3_600_000) time = `${Math.floor(ago / 60_000)}m ago`;
    else if (ago < 86_400_000) time = `${Math.floor(ago / 3_600_000)}h ago`;
    else time = `${Math.floor(ago / 86_400_000)}d ago`;

    return {
      id: row.id,
      title: ACTION_TITLES[row.action] ?? row.action.replace(/\./g, " "),
      body: row.resource_type,
      time,
      read: ago > 86_400_000,
    };
  });

  return NextResponse.json({ notifications });
}

