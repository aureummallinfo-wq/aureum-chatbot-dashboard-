import { describe, expect, it, vi } from "vitest";
import type { DifyEngineStatus as DifyServiceStatus } from "@/lib/dify/contracts";
import { getDifyEngineStatus, getDifyKnowledgeStatus } from "@/lib/dify/status";

const now = () => new Date("2026-12-01T08:00:00.000Z");

function createClientWith(status: DifyServiceStatus) {
  const statusMethod = vi.fn().mockResolvedValue(status);
  const createClient = vi.fn(() => ({ status: statusMethod }));
  return { createClient, statusMethod };
}

describe("Dify engine status presentation", () => {
  it("keeps a disabled runtime offline without probing the network", async () => {
    const disabled = createClientWith({
      enabled: false,
      configured: false,
      ready: false,
      code: "disabled",
      latencyMs: null,
      httpStatus: null,
    });

    await expect(getDifyEngineStatus({
      environment: { NODE_ENV: "test", DIFY_ENABLED: "false" },
      now,
      createClient: disabled.createClient,
    })).resolves.toEqual({
      state: "disabled",
      enabled: false,
      configured: false,
      reachable: false,
      code: "disabled",
      latencyMs: null,
      endpoint: "http://127.0.0.1:3100/v1",
      checkedAt: "2026-12-01T08:00:00.000Z",
    });
    expect(disabled.statusMethod).toHaveBeenCalledTimes(1);
  });

  it("requires both the private endpoint and application credential", async () => {
    const createClient = vi.fn();

    const result = await getDifyEngineStatus({
      environment: {
        NODE_ENV: "test",
        DIFY_ENABLED: "true",
        DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
      },
      now,
      createClient,
    });

    expect(result).toMatchObject({
      state: "unconfigured",
      enabled: true,
      configured: false,
      reachable: false,
      code: "configuration_error",
    });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("reports online only after the authenticated parameters probe succeeds", async () => {
    const ready = createClientWith({
      enabled: true,
      configured: true,
      ready: true,
      code: "ready",
      latencyMs: 18,
      httpStatus: 200,
    });

    const result = await getDifyEngineStatus({
      environment: {
        NODE_ENV: "test",
        DIFY_ENABLED: "true",
        DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
        DIFY_AUREUM_APP_API_KEY: "server-only-app-key",
      },
      now,
      createClient: ready.createClient,
    });

    expect(result).toMatchObject({
      state: "online",
      enabled: true,
      configured: true,
      reachable: true,
      code: "ready",
      latencyMs: 18,
    });
    expect(ready.createClient).toHaveBeenCalledWith(expect.objectContaining({
      enabled: true,
      baseUrl: "http://127.0.0.1:3100/v1",
      appApiKey: "server-only-app-key",
    }));
  });

  it("keeps authentication failures offline", async () => {
    const rejected = createClientWith({
      enabled: true,
      configured: true,
      ready: false,
      code: "authentication_error",
      latencyMs: 11,
      httpStatus: 401,
    });

    const result = await getDifyEngineStatus({
      environment: {
        NODE_ENV: "test",
        DIFY_ENABLED: "true",
        DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
        DIFY_AUREUM_APP_API_KEY: "invalid-server-key",
      },
      now,
      createClient: rejected.createClient,
    });

    expect(result).toMatchObject({
      state: "offline",
      configured: true,
      reachable: false,
      code: "authentication_error",
    });
  });

  it("never exposes credentials through the endpoint label", async () => {
    const secret = "private-password";
    const result = await getDifyEngineStatus({
      environment: {
        NODE_ENV: "test",
        DIFY_ENABLED: "true",
        DIFY_INTERNAL_BASE_URL: `http://user:${secret}@127.0.0.1:3100/v1`,
        DIFY_AUREUM_APP_API_KEY: "server-only-app-key",
      },
      now,
    });

    expect(result.state).toBe("unconfigured");
    expect(result.endpoint).toBe("http://127.0.0.1:3100/v1");
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});

describe("Dify knowledge configuration presentation", () => {
  it("keeps knowledge synchronization disabled by default", () => {
    expect(getDifyKnowledgeStatus({ NODE_ENV: "test", DIFY_ENABLED: "false" })).toEqual({
      state: "disabled",
      enabled: false,
      configured: false,
      code: "disabled",
    });
  });

  it("requires the server-only knowledge credential and dataset reference together", () => {
    const status = getDifyKnowledgeStatus({
      NODE_ENV: "test",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
      DIFY_AUREUM_APP_API_KEY: "server-only-app-key",
    });
    expect(status).toEqual({
      state: "unconfigured",
      enabled: true,
      configured: false,
      code: "credentials_missing",
    });
  });

  it("reports only sanitized knowledge readiness", () => {
    const secret = "server-only-knowledge-key";
    const dataset = "11111111-1111-4111-8111-111111111111";
    const status = getDifyKnowledgeStatus({
      NODE_ENV: "test",
      DIFY_ENABLED: "true",
      DIFY_INTERNAL_BASE_URL: "http://127.0.0.1:3100/v1",
      DIFY_AUREUM_APP_API_KEY: "server-only-app-key",
      DIFY_KNOWLEDGE_API_KEY: secret,
      DIFY_AUREUM_DATASET_ID: dataset,
    });
    expect(status).toEqual({ state: "configured", enabled: true, configured: true, code: "configured" });
    expect(JSON.stringify(status)).not.toContain(secret);
    expect(JSON.stringify(status)).not.toContain(dataset);
  });
});
