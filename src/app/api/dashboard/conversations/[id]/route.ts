import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(_request: Request, context: RouteContext) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return json({ error: "Not authenticated." }, 401);
  }

  const { id } = await context.params;

  try {
    await ensureWidgetTablesOnce();
    const db = getSqlExecutor();

    const convRows = (await db.query(
      `SELECT c.id, c.visitor_id, c.created_at, c.updated_at,
              CASE WHEN c.canonical_conversation_id IS NULL THEN 'unregistered'
                   ELSE COALESCE(lead_sync.status, 'unavailable') END AS crm_sync_status,
              COALESCE(lead_sync.attempts, 0)::int AS crm_sync_attempts,
              CASE WHEN lead_sync.last_error_code ~ '^[a-z0-9_]{1,80}$' THEN lead_sync.last_error_code ELSE NULL END AS crm_last_error_code
       FROM chatbot_widget_conversations c
       LEFT JOIN LATERAL (
         SELECT status, attempts, last_error_code
         FROM chatbot_crm_outbox
         WHERE aggregate_id = c.canonical_conversation_id AND event_type = 'lead.registered'
         ORDER BY created_at DESC, id DESC LIMIT 1
       ) lead_sync ON TRUE
       WHERE c.id = $1 AND c.workspace_id = $2 LIMIT 1`,
      [id, session.workspaceId],
    )) as Array<{ id: string; visitor_id: string; created_at: string; updated_at: string; crm_sync_status: string; crm_sync_attempts: number; crm_last_error_code: string | null }>;

    if (!convRows[0]) return json({ error: "Conversation not found." }, 404);

    const messages = (await db.query(
      `SELECT id, role, content, created_at
       FROM chatbot_widget_messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC, id ASC`,
      [id],
    )) as Array<{ id: string; role: string; content: string; created_at: string }>;

    return json({ conversation: convRows[0], messages });
  } catch (error) {
    console.error("dashboard_conversation_detail_failed", { error: error instanceof Error ? error.name : "unknown" });
    return json({ error: "The conversation transcript is temporarily unavailable." }, 503);
  }
}
