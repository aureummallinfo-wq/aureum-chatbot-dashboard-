import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

function boundedInteger(value: string | null, fallback: number, minimum: number, maximum: number) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, minimum), maximum);
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

type SummaryRow = {
  total: number | string;
  active_24h: number | string;
  messages: number | string;
  visitor_last: number | string;
};

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) return json({ error: "Not authenticated." }, 401);

  const url = new URL(request.url);
  const search = (url.searchParams.get("search")?.trim() ?? "").slice(0, 120);
  const requestedRole = url.searchParams.get("lastRole");
  const lastRole = requestedRole === "user" || requestedRole === "assistant" ? requestedRole : null;
  const order = url.searchParams.get("order") === "oldest" ? "ASC" : "DESC";
  const limit = boundedInteger(url.searchParams.get("limit"), 40, 1, 100);
  const offset = boundedInteger(url.searchParams.get("offset"), 0, 0, 100_000);

  try {
    await ensureWidgetTablesOnce();
    const db = getSqlExecutor();
    const conditions = ["c.workspace_id = $1"];
    const filterParams: unknown[] = [session.workspaceId];

    if (search) {
      filterParams.push(`%${search.toLowerCase()}%`);
      conditions.push(`EXISTS (
        SELECT 1
        FROM chatbot_widget_messages search_message
        WHERE search_message.conversation_id = c.id
          AND LOWER(search_message.content) LIKE $${filterParams.length}
      )`);
    }

    if (lastRole) {
      filterParams.push(lastRole);
      conditions.push(`(
        SELECT latest_message.role
        FROM chatbot_widget_messages latest_message
        WHERE latest_message.conversation_id = c.id
        ORDER BY latest_message.created_at DESC, latest_message.id DESC
        LIMIT 1
      ) = $${filterParams.length}`);
    }

    const where = conditions.join("\n        AND ");
    const listParams = [...filterParams, limit, offset];
    const limitParameter = filterParams.length + 1;
    const offsetParameter = filterParams.length + 2;

    const [rows, filteredRows, summaryRows] = await Promise.all([
      db.query(
        `SELECT
           c.id,
           c.visitor_id,
           c.created_at,
           c.updated_at,
           (SELECT COUNT(*)::int FROM chatbot_widget_messages message WHERE message.conversation_id = c.id) AS message_count,
           (SELECT message.content FROM chatbot_widget_messages message WHERE message.conversation_id = c.id ORDER BY message.created_at DESC, message.id DESC LIMIT 1) AS last_message,
           (SELECT message.role FROM chatbot_widget_messages message WHERE message.conversation_id = c.id ORDER BY message.created_at DESC, message.id DESC LIMIT 1) AS last_message_role,
           (SELECT message.content FROM chatbot_widget_messages message WHERE message.conversation_id = c.id AND message.role = 'user' ORDER BY message.created_at ASC, message.id ASC LIMIT 1) AS first_user_message
         FROM chatbot_widget_conversations c
         WHERE ${where}
         ORDER BY c.updated_at ${order}, c.id ${order}
         LIMIT $${limitParameter} OFFSET $${offsetParameter}`,
        listParams,
      ),
      db.query(
        `SELECT COUNT(*)::int AS count
         FROM chatbot_widget_conversations c
         WHERE ${where}`,
        filterParams,
      ) as Promise<Array<{ count: number | string }>>,
      db.query(
        `WITH scoped AS (
           SELECT
             c.id,
             c.updated_at,
             (SELECT COUNT(*)::int FROM chatbot_widget_messages message WHERE message.conversation_id = c.id) AS message_count,
             (SELECT message.role FROM chatbot_widget_messages message WHERE message.conversation_id = c.id ORDER BY message.created_at DESC, message.id DESC LIMIT 1) AS last_message_role
           FROM chatbot_widget_conversations c
           WHERE c.workspace_id = $1
         )
         SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE updated_at >= NOW() - INTERVAL '24 hours')::int AS active_24h,
           COALESCE(SUM(message_count), 0)::int AS messages,
           COUNT(*) FILTER (WHERE last_message_role = 'user')::int AS visitor_last
         FROM scoped`,
        [session.workspaceId],
      ) as Promise<SummaryRow[]>,
    ]);

    const summary = summaryRows[0] ?? { total: 0, active_24h: 0, messages: 0, visitor_last: 0 };
    return json({
      conversations: rows,
      total: Number(summary.total),
      filteredTotal: Number(filteredRows[0]?.count ?? 0),
      generatedAt: new Date().toISOString(),
      summary: {
        total: Number(summary.total),
        active24h: Number(summary.active_24h),
        messages: Number(summary.messages),
        visitorLast: Number(summary.visitor_last),
      },
    });
  } catch (error) {
    console.error("dashboard_conversations_list_failed", { error: error instanceof Error ? error.name : "unknown" });
    return json({ error: "Conversation data is temporarily unavailable." }, 503);
  }
}

