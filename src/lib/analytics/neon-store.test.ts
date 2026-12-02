import { describe, expect, it } from "vitest";
import type { SqlExecutor } from "@/lib/db/neon";
import { createPostgresAnalyticsStore } from "@/lib/analytics/neon-store";

describe("Postgres analytics store", () => {
  it("returns aggregate-only journey, usage, capacity, channel, and agent evidence", async () => {
    const statements: string[] = [];
    const parameterSets: Array<unknown[] | undefined> = [];
    const query: SqlExecutor["query"] = async (statement, parameters) => {
      statements.push(statement);
      parameterSets.push(parameters);
      if (statement.includes("AS started")) return [{ started: "5", registered: "4", callback_requested: "1", site_visit_requested: "1", crm_synchronized: "3" }];
      if (statement.includes("assistant_replies")) return [{ assistant_replies: "14", model: "8", deterministic: "5", deterministic_fallback: "1" }];
      if (statement.includes("operation_requests")) return [{ operation_requests: "40", peak_hourly_conversation_starts: "3", conversation_turn_p95_ms: "712.4", active_sessions: "2" }];
      if (statement.includes("COALESCE(conversation.agent_version")) return [{ agent_version: "sales.1", channel: "website", conversations: "5", messages: "28" }];
      return [{ channel: "website", conversations: "5", messages: "28" }];
    };
    const store = createPostgresAnalyticsStore({ query });
    const from = new Date("2026-11-01T00:00:00.000Z");
    const to = new Date("2026-12-01T00:00:00.000Z");
    const result = await store.aggregate({ from, to });

    expect(result).toMatchObject({
      journey: { started: 5, registered: 4, qualified: null, callbackRequested: 1, siteVisitRequested: 1, crmSynchronized: 3 },
      usage: { assistantReplies: 14, model: 8, deterministic: 5, deterministicFallback: 1 },
      capacity: { operationRequests: 40, peakHourlyConversationStarts: 3, conversationTurnP95Ms: 712, activeSessions: 2 },
      agentVersions: [{ agentVersion: "sales.1", channel: "website", conversations: 5, messages: 28 }],
    });
    expect(result.channels).toEqual([
      { channel: "website", conversations: 5, messages: 28 },
      { channel: "whatsapp", conversations: 0, messages: 0 },
      { channel: "messenger", conversations: 0, messages: 0 },
      { channel: "instagram", conversations: 0, messages: 0 },
    ]);
    expect(statements).toHaveLength(5);
    expect(parameterSets.every((parameters) => JSON.stringify(parameters) === JSON.stringify([from.toISOString(), to.toISOString()]))).toBe(true);
  });

  it("never selects customer content, contact data, identifiers, credentials, or CRM payloads", async () => {
    const statements: string[] = [];
    const query: SqlExecutor["query"] = async (statement) => {
      statements.push(statement);
      if (statement.includes("AS started")) return [{ started: "0", registered: "0", callback_requested: "0", site_visit_requested: "0", crm_synchronized: "0" }];
      if (statement.includes("assistant_replies")) return [{ assistant_replies: "0", model: "0", deterministic: "0", deterministic_fallback: "0" }];
      if (statement.includes("operation_requests")) return [{ operation_requests: "0", peak_hourly_conversation_starts: "0", conversation_turn_p95_ms: null, active_sessions: "0" }];
      return [];
    };
    await createPostgresAnalyticsStore({ query }).aggregate({ from: new Date(0), to: new Date(1) });
    expect(statements.join("\n")).not.toMatch(/message\.content|first_name|last_name|phone|email|session_token|payload|conversation\.id\s+AS/i);
  });
});
