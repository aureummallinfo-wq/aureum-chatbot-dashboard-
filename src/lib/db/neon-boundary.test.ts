import { describe, expect, it, vi } from "vitest";
import { createBoundaryVerifiedSqlExecutor } from "@/lib/db/neon";

const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  CHATBOT_DATABASE_URL: "postgresql://runtime@database.example.com/aureum_chatbot_staging?sslmode=require",
  CHATBOT_DATABASE_NAME: "aureum_chatbot_staging",
  CHATBOT_DATABASE_INSTANCE_ID: "44444444-4444-4444-8444-444444444444",
  CHATBOT_DATABASE_ENVIRONMENT: "staging",
  CHATBOT_DATABASE_RUNTIME_ROLE: "chatbot_runtime",
};

const identity = {
  platform_id: "aureum-chatbot-central",
  database_instance_id: "44444444-4444-4444-8444-444444444444",
  database_purpose: "chatbot",
  environment: "staging",
    schema_version: 12,
  database_name: "aureum_chatbot_staging",
  connected_database: "aureum_chatbot_staging",
  connected_role: "chatbot_runtime",
};

describe("boundary-verified SQL executor", () => {
  it("verifies identity once before application queries", async () => {
    const query = vi.fn(async (statement: string) => statement.includes("chatbot_platform_identity") ? [identity] : [{ ok: true }]);
    const sql = createBoundaryVerifiedSqlExecutor({ query }, environment);
    await expect(sql.query("SELECT 1 AS ok")).resolves.toEqual([{ ok: true }]);
    await expect(sql.query("SELECT 2 AS ok")).resolves.toEqual([{ ok: true }]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0][0]).toContain("chatbot_platform_identity");
  });

  it("never executes an application query after a boundary mismatch", async () => {
    const query = vi.fn(async (statement: string) => statement.includes("chatbot_platform_identity")
      ? [{ ...identity, database_purpose: "crm" }]
      : [{ forbidden: true }]);
    const sql = createBoundaryVerifiedSqlExecutor({ query }, environment);
    await expect(sql.query("DELETE FROM chatbot_messages")).rejects.toMatchObject({
      name: "DatabaseBoundaryError",
    });
    expect(query).toHaveBeenCalledOnce();
  });
});

