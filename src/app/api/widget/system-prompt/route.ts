import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { sameDashboardOrigin } from "@/lib/auth/origin";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT widget_system_prompt FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
    [session.workspaceId],
  )) as Array<{ widget_system_prompt: string }>;

  if (!rows[0]) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  return NextResponse.json({ systemPrompt: rows[0].widget_system_prompt });
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  if (session.role !== "owner" && session.role !== "admin") {
    return NextResponse.json({ error: "Workspace admin access is required." }, { status: 403 });
  }
  if (!sameDashboardOrigin(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  let body: { systemPrompt?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (typeof body.systemPrompt !== "string") {
    return NextResponse.json({ error: "systemPrompt must be a string." }, { status: 400 });
  }

  const prompt = body.systemPrompt.trim().slice(0, 4000);

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();
  const rows = await db.query(
    [
      "WITH changed AS (",
      "UPDATE chatbot_workspaces SET widget_system_prompt = $1 WHERE id = $2",
      "AND widget_system_prompt IS DISTINCT FROM $1",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = $2",
      " AND actor.user_id = $3 AND actor.role IN ('owner', 'admin'))",
      "RETURNING id",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT $2, $3, 'widget.prompt.updated', 'widget', changed.id,",
      " jsonb_build_object('changedFields', jsonb_build_array('systemPrompt')) FROM changed RETURNING id",
      ")",
      "SELECT changed.id FROM changed JOIN logged ON true",
      "UNION ALL",
      "SELECT w.id FROM chatbot_workspaces w WHERE w.id = $2",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = w.id",
      " AND actor.user_id = $3 AND actor.role IN ('owner', 'admin'))",
      "AND NOT EXISTS (SELECT 1 FROM changed)",
    ].join("\n"),
    [prompt, session.workspaceId, session.userId],
  );
  if (!rows[0]) {
    return NextResponse.json({ error: "Workspace admin access is required." }, { status: 403 });
  }

  return NextResponse.json({ updated: true });
}
