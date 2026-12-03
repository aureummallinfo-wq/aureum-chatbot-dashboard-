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
  crm_pending: number | string;
  crm_processing: number | string;
  crm_succeeded: number | string;
  crm_dead: number | string;
};

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) return json({ error: "Not authenticated." }, 401);

  const url = new URL(request.url);
  const search = (url.searchParams.get("search")?.trim() ?? "").slice(0, 120);
  const requestedRole = url.searchParams.get("lastRole");
  const lastRole = requestedRole === "user" || requestedRole === "assistant" ? requestedRole : null;
  const order = url.searchParams.get("order") === "oldest" ? "ASC" : "DESC";
  const requestedCrmStatus = url.searchParams.get("crmStatus");
  const crmStatus = ["pending", "processing", "succeeded", "dead", "unregistered", "unavailable"].includes(requestedCrmStatus ?? "")
    ? requestedCrmStatus : null;
  const limit = boundedInteger(url.searchParams.get("limit"), 40, 1, 100);
  const offset = boundedInteger(url.searchParams.get("offset"), 0, 0, 100_000);

  try {
    await ensureWidgetTablesOnce();
    const db = getSqlExecutor();
    const crmJoin = `LEFT JOIN LATERAL (
      SELECT status, attempts, last_error_code
      FROM chatbot_crm_outbox
      WHERE aggregate_id = c.canonical_conversation_id AND event_type = 'lead.registered'
      ORDER BY created_at DESC, id DESC LIMIT 1
    ) lead_sync ON TRUE`;
    const crmState = `CASE WHEN c.canonical_conversation_id IS NULL THEN 'unregistered'
      ELSE COALESCE(lead_sync.status, 'unavailable') END`;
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

    if (crmStatus) {
      filterParams.push(crmStatus);
      conditions.push(`(${crmState}) = $${filterParams.length}`);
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
           ${crmState} AS crm_sync_status,
           COALESCE(lead_sync.attempts, 0)::int AS crm_sync_attempts,
           CASE WHEN lead_sync.last_error_code ~ '^[a-z0-9_]{1,80}$' THEN lead_sync.last_error_code ELSE NULL END AS crm_last_error_code,
           (SELECT COUNT(*)::int FROM chatbot_widget_messages message WHERE message.conversation_id = c.id) AS message_count,
           (SELECT message.content FROM chatbot_widget_messages message WHERE message.conversation_id = c.id ORDER BY message.created_at DESC, message.id DESC LIMIT 1) AS last_message,
           (SELECT message.role FROM chatbot_widget_messages message WHERE message.conversation_id = c.id ORDER BY message.created_at DESC, message.id DESC LIMIT 1) AS last_message_role,
           (SELECT message.content FROM chatbot_widget_messages message WHERE message.conversation_id = c.id AND message.role = 'user' ORDER BY message.created_at ASC, message.id ASC LIMIT 1) AS first_user_message
         FROM chatbot_widget_conversations c
         ${crmJoin}
         WHERE ${where}
         ORDER BY c.updated_at ${order}, c.id ${order}
         LIMIT $${limitParameter} OFFSET $${offsetParameter}`,
        listParams,
      ),
      db.query(
        `SELECT COUNT(*)::int AS count
         FROM chatbot_widget_conversations c
         ${crmJoin}
         WHERE ${where}`,
        filterParams,
      ) as Promise<Array<{ count: number | string }>>,
      db.query(
        `WITH scoped AS (
           SELECT
             c.id,
             c.updated_at,
             ${crmState} AS crm_sync_status,
             (SELECT COUNT(*)::int FROM chatbot_widget_messages message WHERE message.conversation_id = c.id) AS message_count,
             (SELECT message.role FROM chatbot_widget_messages message WHERE message.conversation_id = c.id ORDER BY message.created_at DESC, message.id DESC LIMIT 1) AS last_message_role
           FROM chatbot_widget_conversations c
           ${crmJoin}
           WHERE c.workspace_id = $1
         )
         SELECT
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE updated_at >= NOW() - INTERVAL '24 hours')::int AS active_24h,
           COALESCE(SUM(message_count), 0)::int AS messages,
           COUNT(*) FILTER (WHERE last_message_role = 'user')::int AS visitor_last,
           COUNT(*) FILTER (WHERE crm_sync_status = 'pending')::int AS crm_pending,
           COUNT(*) FILTER (WHERE crm_sync_status = 'processing')::int AS crm_processing,
           COUNT(*) FILTER (WHERE crm_sync_status = 'succeeded')::int AS crm_succeeded,
           COUNT(*) FILTER (WHERE crm_sync_status = 'dead')::int AS crm_dead
         FROM scoped`,
        [session.workspaceId],
      ) as Promise<SummaryRow[]>,
    ]);

    const summary = summaryRows[0] ?? { total: 0, active_24h: 0, messages: 0, visitor_last: 0, crm_pending: 0, crm_processing: 0, crm_succeeded: 0, crm_dead: 0 };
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
        crm: {
          pending: Number(summary.crm_pending),
          processing: Number(summary.crm_processing),
          succeeded: Number(summary.crm_succeeded),
          dead: Number(summary.crm_dead),
        },
      },
    });
  } catch (error) {
    console.error("dashboard_conversations_list_failed", { error: error instanceof Error ? error.name : "unknown" });
    return json({ error: "Conversation data is temporarily unavailable." }, 503);
  }
}
