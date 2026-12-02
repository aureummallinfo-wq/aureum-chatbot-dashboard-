import { describe, expect, it } from "vitest";
import type { SqlExecutor } from "@/lib/db/neon";
import { createPostgresConversationControlStore } from "@/lib/conversations/neon-store";

describe("Postgres conversation control store", () => {
  it("summarizes lifecycle, channel, message, and CRM delivery state", async () => {
    let statement = "";
    const query: SqlExecutor["query"] = async (sql) => {
      statement = sql;
      return [{
        total: "3", active: "1", expired: "1", closed: "1",
        website: "3", whatsapp: "0", messenger: "0", instagram: "0",
        messages: "12", crm_pending: "1", crm_processing: "0", crm_succeeded: "1", crm_dead: "1",
      }];
    };
    const store = createPostgresConversationControlStore({ query } satisfies SqlExecutor);

    await expect(store.summary()).resolves.toEqual({
      total: 3,
      messages: 12,
      byStatus: { active: 1, expired: 1, closed: 1 },
      byChannel: { website: 3, whatsapp: 0, messenger: 0, instagram: 0 },
      crm: { pending: 1, processing: 0, succeeded: 1, dead: 1 },
    });
    expect(statement).not.toMatch(/message\.content|phone|email|session_token/i);
  });

  it("maps a privacy-safe row and binds every filter", async () => {
    let statement = "";
    let parameters: unknown[] | undefined;
    const query: SqlExecutor["query"] = async (sql, values) => {
      statement = sql;
      parameters = values;
      return [{
        id: "44444444-4444-4444-8444-444444444444",
        channel: "website",
        status: "active",
        message_count: "2",
        created_at: "2026-12-01T08:00:00.000Z",
        last_activity_at: "2026-12-01T08:02:00.000Z",
        last_message_at: "2026-12-01T08:02:00.000Z",
        expires_at: "2026-12-01T08:32:00.000Z",
        closed_at: null,
        agent_id: null,
        agent_slug: "aureum-default",
        agent_version_id: null,
        agent_version: "local.1",
        agent_snapshot_checksum: "b".repeat(64),
        agent_environment: "staging",
        agent_deployment_generation: "1",
        crm_status: "succeeded",
        crm_attempts: "1",
        crm_last_error_code: null,
      }];
    };
    const store = createPostgresConversationControlStore({ query } satisfies SqlExecutor);
    const rows = await store.list({ channel: "website", status: "active", limit: 25 });

    expect(parameters).toEqual(["website", "active", 25]);
    expect(statement).not.toMatch(/message\.content|phone|email|session_token/i);
    expect(rows[0]).toMatchObject({
      channel: "website",
      status: "active",
      messageCount: 2,
      crmSync: { status: "succeeded", attempts: 1 },
      agent: { agentSlug: "aureum-default", version: "local.1", generation: 1 },
    });
  });
});
