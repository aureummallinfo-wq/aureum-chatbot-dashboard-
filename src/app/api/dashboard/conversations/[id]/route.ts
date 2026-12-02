import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const { id } = await context.params;

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();

  const convRows = (await db.query(
    `SELECT id, visitor_id, created_at, updated_at
     FROM chatbot_widget_conversations
     WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
    [id, session.workspaceId],
  )) as Array<{ id: string; visitor_id: string; created_at: string; updated_at: string }>;

  if (!convRows[0]) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const messages = (await db.query(
    `SELECT id, role, content, created_at
     FROM chatbot_widget_messages
     WHERE conversation_id = $1
     ORDER BY created_at ASC`,
    [id],
  )) as Array<{ id: string; role: string; content: string; created_at: string }>;

  return NextResponse.json({
    conversation: convRows[0],
    messages,
  });
}
