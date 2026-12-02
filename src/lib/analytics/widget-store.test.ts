import { describe, expect, it } from "vitest";
import type { SqlExecutor } from "@/lib/db/neon";
import { createWidgetAnalyticsStore } from "./widget-store";

describe("widget analytics Postgres store", () => {
  it("scopes both bounded aggregate queries to one workspace and returns counts only", async () => {
    const statements: string[] = [];
    const parameterSets: Array<unknown[] | undefined> = [];
    const query: SqlExecutor["query"] = async (statement, parameters) => {
      statements.push(statement);
      parameterSets.push(parameters);
      if (statement.includes("AS conversations_started")) {
        return [{
          day: "2026-12-01", conversations_started: "2", engaged_started: "1", answered_started: "1",
        }];
      }
      return [{
        day: "2026-12-02", visitor_messages: "4", assistant_replies: "3",
      }];
    };
    const from = new Date("2026-12-01T00:00:00.000Z");
    const to = new Date("2026-12-02T12:34:00.000Z");
    const data = await createWidgetAnalyticsStore({ query }).aggregate({
      workspaceId: "ws-1", from, to,
    });

    expect(data).toEqual({
      conversationDays: [{
        day: "2026-12-01", conversationsStarted: 2, engagedStarted: 1, answeredStarted: 1,
      }],
      messageDays: [{
        day: "2026-12-02", visitorMessages: 4, assistantReplies: 3,
      }],
    });
    expect(statements).toHaveLength(2);
    expect(parameterSets).toEqual([
      ["ws-1", from.toISOString(), to.toISOString()],
      ["ws-1", from.toISOString(), to.toISOString()],
    ]);
    const conversations = statements.find((statement) => statement.includes("AS conversations_started"))!;
    const messages = statements.find((statement) => statement.includes("AS visitor_messages"))!;
    expect(conversations).toMatch(/c\.workspace_id = \$1/);
    expect(conversations).toMatch(/c\.created_at >= \$2::timestamptz[\s\S]*c\.created_at < \$3::timestamptz/);
    expect(conversations).toMatch(/m\.conversation_id = c\.id[\s\S]*m\.created_at < \$3::timestamptz/);
    expect(conversations).toMatch(/COUNT\(DISTINCT c\.id\) FILTER \(WHERE m\.role = 'user'\)/);
    expect(messages).toMatch(/JOIN chatbot_widget_conversations AS c ON c\.id = m\.conversation_id/);
    expect(messages).toMatch(/c\.workspace_id = \$1/);
    expect(messages).toMatch(/m\.created_at >= \$2::timestamptz[\s\S]*m\.created_at < \$3::timestamptz/);
    expect(messages).not.toContain("c.created_at >=");
    expect(statements.join("\n")).not.toMatch(/m\.content|visitor_id|first_name|last_name|phone|email|session_token|payload/i);
  });

  it("rejects malformed database counts rather than emitting corrupt analytics", async () => {
    const query: SqlExecutor["query"] = async (statement) => statement.includes("AS conversations_started")
      ? [{ day: "2026-12-01", conversations_started: "-1", engaged_started: "0", answered_started: "0" }]
      : [];
    await expect(createWidgetAnalyticsStore({ query }).aggregate({
      workspaceId: "ws-1", from: new Date(0), to: new Date(1),
    })).rejects.toThrow();
  });
});
