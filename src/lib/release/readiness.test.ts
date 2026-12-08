import { describe, expect, it, vi } from "vitest";
import type { SqlExecutor } from "@/lib/db/neon";
import { runReleaseReadiness } from "@/lib/release/readiness";

const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  CHATBOT_DATABASE_URL: "postgresql://chatbot@database.example.com/chatbot?sslmode=require",
  CHATBOT_DATABASE_NAME: "chatbot",
  CHATBOT_DATABASE_INSTANCE_ID: "44444444-4444-4444-8444-444444444444",
  CHATBOT_DATABASE_ENVIRONMENT: "staging",
  CHATBOT_DATABASE_RUNTIME_ROLE: "chatbot_runtime",
  CHATBOT_SERVER_ID: "aureum-central-api",
  CHATBOT_PUBLIC_BASE_URL: "https://chatbot-staging.aureummall.info",
  CHATBOT_DEPLOYMENT_ENVIRONMENT: "staging",
  CHATBOT_SERVER_REGION: "sin1",
  CHATBOT_INTERNAL_API_SECRET: "internal-secret-000000000000000000000001",
  CHATBOT_OPERATIONS_SECRET: "operations-secret-000000000000000000001",
  CRON_SECRET: "cron-secret-00000000000000000000000001",
  CRM_SYNC_URL: "https://crm.example.com/api/chatbot/events",
  CRM_SYNC_SECRET: "crm-secret-000000000000000000000000001",
  CHATBOT_ALLOWED_ORIGINS: "https://aureummall.info",
  CHATBOT_ACTIVE_CHANNELS: "website",
  CHATBOT_SAFE_MODE: "true",
};

describe("Goal 08/09 release readiness", () => {
  it("reports ready only after configuration and database checks pass", async () => {
    const query = vi.fn(async (statement: string) => statement.includes("FROM chatbot_platform_identity")
      ? [{
          platform_id: "aureum-chatbot-central",
          database_instance_id: "44444444-4444-4444-8444-444444444444",
          database_purpose: "chatbot",
          environment: "staging",
          schema_version: 12,
          database_name: "chatbot",
          connected_database: "chatbot",
          connected_role: "chatbot_runtime",
        }]
      : [{
          conversations: true,
          messages: true,
          turns: true,
          crm_outbox: true,
          crm_delivery_attempts: true,
          operational_events: true,
          incidents: true,
          incident_events: true,
          platform_identity: true,
          admin_principals: true,
          admin_api_keys: true,
          studio_documents: true,
          studio_document_revisions: true,
          studio_releases: true,
          studio_release_approvals: true,
          studio_integrations: true,
          studio_audit_log: true,
          workspaces: true,
          users: true,
          workspace_members: true,
          widget_conversations: true,
          widget_messages: true,
          knowledge_documents: true,
          knowledge_chunks: true,
        }]);
    const report = await runReleaseReadiness({
      environment,
      database: () => ({ query }) satisfies SqlExecutor,
      now: () => new Date("2026-11-28T14:00:00.000Z"),
    });
    expect(report.ready).toBe(true);
    expect(report.components.database).toMatchObject({ ready: true, code: "database_boundary_and_schema_ready" });
    expect(report.components.topology).toEqual({ ready: true, code: "central_topology_ready" });
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toContain("chatbot_operational_events");
    expect(JSON.stringify(report)).not.toContain("password");
  });

  it("fails closed when an operations migration is missing", async () => {
    const report = await runReleaseReadiness({
      environment,
      database: () => ({
        query: async (statement: string) => statement.includes("FROM chatbot_platform_identity")
          ? [{
              platform_id: "aureum-chatbot-central",
              database_instance_id: "44444444-4444-4444-8444-444444444444",
              database_purpose: "chatbot",
              environment: "staging",
              schema_version: 12,
              database_name: "chatbot",
              connected_database: "chatbot",
              connected_role: "chatbot_runtime",
            }]
          : [{
              conversations: true,
              messages: true,
              turns: true,
              crm_outbox: true,
              crm_delivery_attempts: true,
              operational_events: false,
              incidents: false,
              incident_events: false,
              platform_identity: true,
              admin_principals: true,
              admin_api_keys: true,
              studio_documents: true,
              studio_document_revisions: true,
              studio_releases: true,
              studio_release_approvals: true,
              studio_integrations: true,
              studio_audit_log: true,
              workspaces: true,
              users: true,
              workspace_members: true,
              widget_conversations: true,
              widget_messages: true,
              knowledge_documents: true,
              knowledge_chunks: true,
            }],
      }),
    });
    expect(report.ready).toBe(false);
    expect(report.components.database.code).toBe("database_schema_incomplete");
  });

  it("does not initialize the database when configuration is blocked", async () => {
    const database = vi.fn();
    const report = await runReleaseReadiness({ environment: { NODE_ENV: "test" }, database });
    expect(report.ready).toBe(false);
    expect(report.components.database.code).toBe("configuration_blocked");
    expect(database).not.toHaveBeenCalled();
  });

  it("fails closed when database identity cannot be read", async () => {
    const report = await runReleaseReadiness({
      environment,
      database: () => ({ query: async () => { throw new Error("offline"); } }),
    });
    expect(report.ready).toBe(false);
    expect(report.components.database.code).toBe("database_identity_unavailable");
  });

  it("fails closed when the configured database instance is not expected", async () => {
    const report = await runReleaseReadiness({
      environment,
      database: () => ({
        query: async () => [{
          platform_id: "aureum-chatbot-central",
          database_instance_id: "55555555-5555-4555-8555-555555555555",
          database_purpose: "chatbot",
          environment: "staging",
          schema_version: 12,
          database_name: "chatbot",
          connected_database: "chatbot",
          connected_role: "chatbot_runtime",
        }],
      }),
    });
    expect(report.ready).toBe(false);
    expect(report.components.database.code).toBe("database_instance_mismatch");
  });
});

