import "server-only";

import { getSqlExecutor } from "@/lib/db/neon";
import { getDifyEngineStatus, type DifyEngineStatus } from "@/lib/dify/status";
import {
  ensureKnowledgeTablesOnce,
  listDocuments,
  type KnowledgeDocument,
} from "@/lib/knowledge/db";
import { CHANNEL_RELEASE_STATE } from "@/lib/platform/contract";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

type CountValue = number | string;

type ConversationStatsRow = {
  total: CountValue;
  last_24_hours: CountValue;
  active_7_days: CountValue;
};

type MessageStatsRow = {
  last_24_hours: CountValue;
};

type DailyConversationRow = {
  day: string;
  count: CountValue;
};

export type OverviewTrendPoint = {
  date: string;
  label: string;
  count: number;
};

export type OverviewConversation = {
  id: string;
  visitorId: string;
  updatedAt: string;
  messageCount: number;
  lastMessage: string | null;
  lastMessageRole: "user" | "assistant" | null;
};

export type KnowledgeSummary = {
  total: number;
  live: number;
  unpublished: number;
  processing: number;
  error: number;
  chunks: number;
  liveChunks: number;
};

export type DashboardOverview = {
  generatedAt: string;
  source: "website_widget";
  conversations: {
    total: number;
    last24Hours: number;
    active7Days: number;
    messagesLast24Hours: number;
    trend: OverviewTrendPoint[];
    recent: OverviewConversation[];
  };
  knowledge: KnowledgeSummary;
  channels: {
    active: number;
    planned: number;
  };
  dify: DifyEngineStatus;
};

function numberValue(value: CountValue | null | undefined) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function utcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function buildSevenDayTrend(
  rows: DailyConversationRow[],
  now: Date,
): OverviewTrendPoint[] {
  const counts = new Map(rows.map((row) => [row.day, numberValue(row.count)]));
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - (6 - index));
    const key = utcDateKey(date);
    return {
      date: key,
      label: new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" }).format(date),
      count: counts.get(key) ?? 0,
    };
  });
}

export function summarizeKnowledge(
  documents: Array<Pick<KnowledgeDocument, "status" | "chunk_count" | "is_live">>,
): KnowledgeSummary {
  return documents.reduce<KnowledgeSummary>((summary, document) => {
    summary.total += 1;
    const chunks = numberValue(document.chunk_count);
    summary.chunks += chunks;
    if (document.is_live) {
      summary.live += 1;
      summary.liveChunks += chunks;
    } else if (document.status === "ready") {
      summary.unpublished += 1;
    } else if (document.status === "processing") {
      summary.processing += 1;
    } else {
      summary.error += 1;
    }
    return summary;
  }, { total: 0, live: 0, unpublished: 0, processing: 0, error: 0, chunks: 0, liveChunks: 0 });
}

export async function getDashboardOverview(
  workspaceId: string,
  now = new Date(),
): Promise<DashboardOverview> {
  await Promise.all([ensureWidgetTablesOnce(), ensureKnowledgeTablesOnce()]);
  const db = getSqlExecutor();
  const timestamp = now.toISOString();

  const [conversationRows, messageRows, dailyRows, recentRows, documents, dify] = await Promise.all([
    db.query(
      `SELECT
         COUNT(*)::int AS total,
         COUNT(*) FILTER (WHERE created_at >= $2::timestamptz - interval '24 hours')::int AS last_24_hours,
         COUNT(*) FILTER (WHERE updated_at >= $2::timestamptz - interval '7 days')::int AS active_7_days
       FROM chatbot_widget_conversations
       WHERE workspace_id = $1`,
      [workspaceId, timestamp],
    ) as Promise<ConversationStatsRow[]>,
    db.query(
      `SELECT COUNT(*)::int AS last_24_hours
       FROM chatbot_widget_messages m
       JOIN chatbot_widget_conversations c ON c.id = m.conversation_id
       WHERE c.workspace_id = $1
         AND m.created_at >= $2::timestamptz - interval '24 hours'`,
      [workspaceId, timestamp],
    ) as Promise<MessageStatsRow[]>,
    db.query(
      `SELECT
         to_char((created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
         COUNT(*)::int AS count
       FROM chatbot_widget_conversations
       WHERE workspace_id = $1
         AND created_at >= date_trunc('day', $2::timestamptz AT TIME ZONE 'UTC') - interval '6 days'
       GROUP BY (created_at AT TIME ZONE 'UTC')::date
       ORDER BY (created_at AT TIME ZONE 'UTC')::date`,
      [workspaceId, timestamp],
    ) as Promise<DailyConversationRow[]>,
    db.query(
      `SELECT
         c.id,
         c.visitor_id,
         c.updated_at,
         (SELECT COUNT(*)::int FROM chatbot_widget_messages m WHERE m.conversation_id = c.id) AS message_count,
         (SELECT content FROM chatbot_widget_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
         (SELECT role FROM chatbot_widget_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_message_role
       FROM chatbot_widget_conversations c
       WHERE c.workspace_id = $1
       ORDER BY c.updated_at DESC
       LIMIT 5`,
      [workspaceId],
    ) as Promise<Array<{
      id: string;
      visitor_id: string;
      updated_at: string;
      message_count: CountValue;
      last_message: string | null;
      last_message_role: "user" | "assistant" | null;
    }>>,
    listDocuments(workspaceId),
    getDifyEngineStatus(),
  ]);

  const conversationStats = conversationRows[0];
  const messageStats = messageRows[0];
  const activeChannels = Object.values(CHANNEL_RELEASE_STATE).filter((state) => state === "active").length;
  const plannedChannels = Object.values(CHANNEL_RELEASE_STATE).filter((state) => state === "planned").length;

  return {
    generatedAt: timestamp,
    source: "website_widget",
    conversations: {
      total: numberValue(conversationStats?.total),
      last24Hours: numberValue(conversationStats?.last_24_hours),
      active7Days: numberValue(conversationStats?.active_7_days),
      messagesLast24Hours: numberValue(messageStats?.last_24_hours),
      trend: buildSevenDayTrend(dailyRows, now),
      recent: recentRows.map((row) => ({
        id: row.id,
        visitorId: row.visitor_id,
        updatedAt: row.updated_at,
        messageCount: numberValue(row.message_count),
        lastMessage: row.last_message,
        lastMessageRole: row.last_message_role,
      })),
    },
    knowledge: summarizeKnowledge(documents),
    channels: { active: activeChannels, planned: plannedChannels },
    dify,
  };
}
