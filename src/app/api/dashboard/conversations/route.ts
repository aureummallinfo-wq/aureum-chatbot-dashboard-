import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  const url = new URL(request.url);
  const search = url.searchParams.get("search")?.trim() || "";
  const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 100);
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();

  let query: string;
  let params: unknown[];

  if (search) {
    query = `
      SELECT
        c.id,
        c.visitor_id,
        c.created_at,
        c.updated_at,
        (SELECT COUNT(*)::int FROM chatbot_widget_messages m WHERE m.conversation_id = c.id) AS message_count,
        (SELECT content FROM chatbot_widget_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
        (SELECT role FROM chatbot_widget_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_role,
        (SELECT content FROM chatbot_widget_messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at ASC LIMIT 1) AS first_user_message
      FROM chatbot_widget_conversations c
      WHERE c.workspace_id = $1
        AND EXISTS (
          SELECT 1 FROM chatbot_widget_messages m
          WHERE m.conversation_id = c.id AND LOWER(m.content) LIKE $4
        )
      ORDER BY c.updated_at DESC
      LIMIT $2 OFFSET $3
    `;
    params = [session.workspaceId, limit, offset, `%${search.toLowerCase()}%`];
  } else {
    query = `
      SELECT
        c.id,
        c.visitor_id,
        c.created_at,
        c.updated_at,
        (SELECT COUNT(*)::int FROM chatbot_widget_messages m WHERE m.conversation_id = c.id) AS message_count,
        (SELECT content FROM chatbot_widget_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
        (SELECT role FROM chatbot_widget_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_role,
        (SELECT content FROM chatbot_widget_messages m WHERE m.conversation_id = c.id AND m.role = 'user' ORDER BY m.created_at ASC LIMIT 1) AS first_user_message
      FROM chatbot_widget_conversations c
      WHERE c.workspace_id = $1
      ORDER BY c.updated_at DESC
      LIMIT $2 OFFSET $3
    `;
    params = [session.workspaceId, limit, offset];
  }

  const rows = await db.query(query, params);

  const totalRows = (await db.query(
    "SELECT COUNT(*)::int AS count FROM chatbot_widget_conversations WHERE workspace_id = $1",
    [session.workspaceId],
  )) as Array<{ count: number }>;

  return NextResponse.json({
    conversations: rows,
    total: totalRows[0]?.count ?? 0,
  });
}
