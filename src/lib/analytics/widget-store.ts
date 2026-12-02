import "server-only";
import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import type { WidgetAnalyticsStore } from "./widget-contracts";

const CountSchema = z.union([
  z.number().int().nonnegative(),
  z.string().regex(/^\d+$/),
]).transform(Number);
const DaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export function createWidgetAnalyticsStore(sql: SqlExecutor): WidgetAnalyticsStore {
  return {
    async aggregate({ workspaceId, from, to }) {
      const parameters = [workspaceId, from.toISOString(), to.toISOString()];
      const [conversationRows, messageRows] = await Promise.all([
        sql.query(
          `SELECT
             to_char((c.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
             COUNT(DISTINCT c.id) AS conversations_started,
             COUNT(DISTINCT c.id) FILTER (WHERE m.role = 'user') AS engaged_started,
             COUNT(DISTINCT c.id) FILTER (WHERE m.role = 'assistant') AS answered_started
           FROM chatbot_widget_conversations AS c
           LEFT JOIN chatbot_widget_messages AS m ON m.conversation_id = c.id
             AND m.created_at < $3::timestamptz
           WHERE c.workspace_id = $1
             AND c.created_at >= $2::timestamptz
             AND c.created_at < $3::timestamptz
           GROUP BY (c.created_at AT TIME ZONE 'UTC')::date
           ORDER BY (c.created_at AT TIME ZONE 'UTC')::date`,
          parameters,
        ),
        sql.query(
          `SELECT
             to_char((m.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
             COUNT(*) FILTER (WHERE m.role = 'user') AS visitor_messages,
             COUNT(*) FILTER (WHERE m.role = 'assistant') AS assistant_replies
           FROM chatbot_widget_messages AS m
           JOIN chatbot_widget_conversations AS c ON c.id = m.conversation_id
           WHERE c.workspace_id = $1
             AND m.created_at >= $2::timestamptz
             AND m.created_at < $3::timestamptz
           GROUP BY (m.created_at AT TIME ZONE 'UTC')::date
           ORDER BY (m.created_at AT TIME ZONE 'UTC')::date`,
          parameters,
        ),
      ]);

      const ConversationRowSchema = z.object({
        day: DaySchema,
        conversations_started: CountSchema,
        engaged_started: CountSchema,
        answered_started: CountSchema,
      });
      const MessageRowSchema = z.object({
        day: DaySchema,
        visitor_messages: CountSchema,
        assistant_replies: CountSchema,
      });
      return {
        conversationDays: conversationRows.map((row) => {
          const value = ConversationRowSchema.parse(row);
          return {
            day: value.day,
            conversationsStarted: value.conversations_started,
            engagedStarted: value.engaged_started,
            answeredStarted: value.answered_started,
          };
        }),
        messageDays: messageRows.map((row) => {
          const value = MessageRowSchema.parse(row);
          return {
            day: value.day,
            visitorMessages: value.visitor_messages,
            assistantReplies: value.assistant_replies,
          };
        }),
      };
    },
  };
}

export function getWidgetAnalyticsStore(): WidgetAnalyticsStore {
  return createWidgetAnalyticsStore(getSqlExecutor());
}
