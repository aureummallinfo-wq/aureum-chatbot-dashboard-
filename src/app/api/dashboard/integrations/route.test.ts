import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { getIntegrationStatus } from "@/lib/integrations/status";
import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/integrations/status", () => ({ getIntegrationStatus: vi.fn() }));

const query = vi.fn();
const report = {
  checkedAt: "2026-12-02T12:00:00.000Z",
  providers: [{
    id: "openai", name: "OpenAI", category: "ai", state: "configured", active: true,
    detail: "Credentials present; connection not tested.",
    requirements: [{ name: "API key", envVar: "OPENAI_API_KEY", kind: "credential", configured: true }],
  }],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    workspaceId: "ws-1", userId: "user-1", role: "member",
  } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  query.mockResolvedValue([{ role: "owner" }]);
  vi.mocked(getIntegrationStatus).mockResolvedValue(report as never);
});

describe("GET dashboard integrations", () => {
  it("requires a session before any workspace or provider access", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(getSqlExecutor).not.toHaveBeenCalled();
    expect(getIntegrationStatus).not.toHaveBeenCalled();
  });

  it.each(["member", undefined])("denies current workspace role %s", async (role) => {
    query.mockResolvedValueOnce(role ? [{ role }] : []);
    const response = await GET();
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(getIntegrationStatus).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = $1 AND workspace_id = $2"),
      ["user-1", "ws-1"],
    );
  });

  it.each(["owner", "admin"])("allows current %s membership, independently of stale cookie role", async (role) => {
    query.mockResolvedValueOnce([{ role }]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(report);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = $1 AND workspace_id = $2"),
      ["user-1", "ws-1"],
    );
    expect(getIntegrationStatus).toHaveBeenCalledOnce();
  });

  it("does not authorize a cookie role if the membership was revoked", async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      workspaceId: "ws-1", userId: "user-1", role: "owner",
    } as never);
    query.mockResolvedValueOnce([]);
    expect((await GET()).status).toBe(403);
    expect(getIntegrationStatus).not.toHaveBeenCalled();
  });

  it("fails closed on database error and does not leak connection details", async () => {
    query.mockRejectedValueOnce(new Error("private database URL"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "Integration status is temporarily unavailable." });
      expect(log).toHaveBeenCalledWith("dashboard_integrations_unavailable", { error: "Error" });
    } finally {
      log.mockRestore();
    }
  });

  it("fails closed when the status service is unavailable", async () => {
    vi.mocked(getIntegrationStatus).mockRejectedValueOnce(new Error("provider secret"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(JSON.stringify(await response.json())).not.toContain("provider secret");
    } finally {
      log.mockRestore();
    }
  });
});
