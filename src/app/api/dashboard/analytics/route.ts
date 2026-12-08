import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

export async function GET(_request?: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const memberCheck = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];
  if (!memberCheck.length) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [conversations, messages, knowledge, activity] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS last_7d,
         COUNT(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS last_30d,
       COUNT(*) FILTER (WHERE status = 'active' AND expires_at > clock_timestamp())::int AS active
       FROM chatbot_conversations
       WHERE id IN (
         SELECT canonical_conversation_id FROM chatbot_widget_conversations WHERE workspace_id = $1
         UNION
         SELECT canonical_conversation_id FROM chatbot_channel_conversations WHERE workspace_id = $1
       )`,
      [session.workspaceId],
    ) as Promise<{ total: number; last_7d: number; last_30d: number; active: number }[]>,
    db.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE m.role = 'user')::int AS user_messages,
         COUNT(*) FILTER (WHERE m.role = 'assistant')::int AS assistant_messages
       FROM chatbot_messages m
       JOIN chatbot_conversations c ON c.id = m.conversation_id
       WHERE c.id IN (
         SELECT canonical_conversation_id FROM chatbot_widget_conversations WHERE workspace_id = $1
         UNION
         SELECT canonical_conversation_id FROM chatbot_channel_conversations WHERE workspace_id = $1
       )`,
      [session.workspaceId],
    ) as Promise<{ total: number; user_messages: number; assistant_messages: number }[]>,
    db.query(
      `SELECT
         COUNT(*)::int AS documents,
         COALESCE(SUM((SELECT COUNT(*) FROM chatbot_knowledge_chunks WHERE document_id = d.id)), 0)::int AS chunks
       FROM chatbot_knowledge_documents d
       WHERE d.workspace_id = $1`,
      [session.workspaceId],
    ) as Promise<{ documents: number; chunks: number }[]>,
    db.query(
      `SELECT action, COUNT(*)::int AS count
       FROM chatbot_workspace_activity
       WHERE workspace_id = $1 AND occurred_at > now() - interval '30 days'
       GROUP BY action
       ORDER BY count DESC
       LIMIT 10`,
      [session.workspaceId],
    ) as Promise<{ action: string; count: number }[]>,
  ]);

  const conversationStats = conversations[0] ?? { total: 0, last_7d: 0, last_30d: 0, active: 0 };
  const messageStats = messages[0] ?? { total: 0, user_messages: 0, assistant_messages: 0 };
  const knowledgeStats = knowledge[0] ?? { documents: 0, chunks: 0 };

  return NextResponse.json({
    conversations: conversationStats,
    messages: messageStats,
    knowledge: knowledgeStats,
    recentActivity: activity,
    avgTurnsPerConversation: conversationStats.total > 0
      ? Math.round(messageStats.user_messages / conversationStats.total * 10) / 10
      : 0,
  }, { headers: { "Cache-Control": "no-store" } });
}

