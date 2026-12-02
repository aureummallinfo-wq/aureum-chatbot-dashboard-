import { describe, expect, it } from "vitest";
import type { DatabaseIdentity } from "@/lib/db/identity";
import { buildPlatformTopology, PlatformTopologyError } from "@/lib/platform/topology";

const identity: DatabaseIdentity = {
  platformId: "aureum-chatbot-central",
  databaseInstanceId: "44444444-4444-4444-8444-444444444444",
  databasePurpose: "chatbot",
  environment: "staging",
  schemaVersion: 7,
  databaseName: "aureum_chatbot_staging",
  connectedDatabase: "aureum_chatbot_staging",
  connectedRole: "chatbot_runtime",
};

const environment: NodeJS.ProcessEnv = {
  NODE_ENV: "test",
  CHATBOT_SERVER_ID: "aureum-central-api",
  CHATBOT_PUBLIC_BASE_URL: "https://chatbot-staging.aureummall.info",
  CHATBOT_DEPLOYMENT_ENVIRONMENT: "staging",
  CHATBOT_SERVER_REGION: "sin1",
  CRM_SYNC_URL: "https://crm.aureummall.info/api/chatbot/events",
};

describe("Goal 10 central platform topology", () => {
  it("separates central server, Chatbot Database, and CRM ownership", () => {
    const topology = buildPlatformTopology(identity, environment);
    expect(topology.server.role).toBe("central_api_and_control_plane");
    expect(topology.database.purpose).toBe("chatbot");
    expect(topology.crm.directDatabaseAccess).toBe(false);
    expect(topology.crm.integrationBoundary).toBe("signed_https_outbox");
  });

  it("rejects a direct CRM database credential", () => {
    expect(() => buildPlatformTopology(identity, {
      ...environment,
      CRM_DATABASE_URL: "postgresql://forbidden.example/crm",
    })).toThrowError(PlatformTopologyError);
  });

  it("rejects a server/database environment mismatch", () => {
    expect(() => buildPlatformTopology(identity, {
      ...environment,
      CHATBOT_DEPLOYMENT_ENVIRONMENT: "production",
    })).toThrowError(PlatformTopologyError);
  });

  it("rejects colocating the CRM receiver on the public chatbot origin", () => {
    expect(() => buildPlatformTopology(identity, {
      ...environment,
      CRM_SYNC_URL: "https://chatbot-staging.aureummall.info/api/crm",
    })).toThrowError(PlatformTopologyError);
  });
});
