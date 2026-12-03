import { beforeEach, describe, expect, it, vi } from "vitest";
import { validateWorkspaceApiToken } from "@/lib/workspace-tokens/service";
import { getWidgetAnalyticsStore } from "@/lib/analytics/widget-store";
import { GET } from "./route";

vi.mock("@/lib/workspace-tokens/service", () => ({ validateWorkspaceApiToken: vi.fn() }));
vi.mock("@/lib/analytics/widget-store", () => ({ getWidgetAnalyticsStore: vi.fn() }));

const rawToken = `aur_live_${"A".repeat(43)}`;
const aggregate = vi.fn();
function request(query = "", headers: HeadersInit = {}) {
  return new Request(`https://dashboard.test/api/v1/analytics${query}`, { headers });
}
const bearer = { Authorization: `Bearer ${rawToken}` };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(validateWorkspaceApiToken).mockResolvedValue({ workspaceId: "ws-1", tokenId: "tok-1" });
  vi.mocked(getWidgetAnalyticsStore).mockReturnValue({ aggregate } as never);
  aggregate.mockResolvedValue({ conversationDays: [], messageDays: [] });
});

describe("GET versioned workspace analytics", () => {
  it("returns bounded, private, workspace-scoped aggregates for a live analytics token", async () => {
    const response = await GET(request("?windowDays=7&workspaceId=ws-attacker", bearer));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Vary")).toBe("Authorization");
    expect(body.window.days).toBe(7);
    expect(body.trend).toHaveLength(7);
    expect(body.summary.conversationsStarted).toBe(0);
    expect(body.coverage).toEqual({
      channel: "website", lead: "unavailable", crm: "unavailable", cost: "unavailable",
    });
    expect(validateWorkspaceApiToken).toHaveBeenCalledWith(rawToken, "analytics:read");
    expect(aggregate).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: "ws-1", from: expect.any(Date), to: expect.any(Date),
    }));
    expect(JSON.stringify(body)).not.toMatch(/content|visitorId|conversationId|email|phone|aur_live_/i);
  });

  it("defaults to a 30-day UTC window and accepts the 90-day bound", async () => {
    const defaultResponse = await GET(request("", bearer));
    expect((await defaultResponse.json()).trend).toHaveLength(30);
    const maxResponse = await GET(request("?windowDays=90", bearer));
    expect((await maxResponse.json()).trend).toHaveLength(90);
  });

  it.each([
    ["missing", undefined],
    ["wrong scheme", { Authorization: `Basic ${rawToken}` }],
    ["short token", { Authorization: "Bearer aur_live_short" }],
    ["combined header", { Authorization: `Bearer ${rawToken}, Bearer ${rawToken}` }],
  ])("rejects %s Authorization before a database query", async (_description, headers) => {
    const response = await GET(request("?token=" + rawToken, headers));
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("WWW-Authenticate")).toBe('Bearer realm="workspace-analytics"');
    expect(validateWorkspaceApiToken).not.toHaveBeenCalled();
    expect(aggregate).not.toHaveBeenCalled();
    expect(JSON.stringify(await response.json())).not.toContain(rawToken);
  });

  it("never falls back to cookies or a query credential", async () => {
    const response = await GET(request(`?token=${rawToken}`, { Cookie: "session=valid" }));
    expect(response.status).toBe(401);
    expect(validateWorkspaceApiToken).not.toHaveBeenCalled();
  });

  it("rejects revoked, expired, wrong-scope, and unknown tokens identically", async () => {
    vi.mocked(validateWorkspaceApiToken).mockResolvedValue(null);
    const response = await GET(request("", bearer));
    expect(response.status).toBe(401);
    expect(response.headers.get("WWW-Authenticate")).toBe('Bearer realm="workspace-analytics"');
    expect(aggregate).not.toHaveBeenCalled();
    expect(await response.json()).toEqual({ error: "Invalid or missing bearer token." });
  });

  it("rejects unbounded or ambiguous windows without aggregating", async () => {
    for (const query of ["?windowDays=365", "?windowDays=7&windowDays=90", "?windowDays=0"]) {
      const response = await GET(request(query, bearer));
      expect(response.status).toBe(400);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(aggregate).not.toHaveBeenCalled();
  });

  it("fails closed if the token lookup is unavailable", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(validateWorkspaceApiToken).mockRejectedValueOnce(new Error("database is unavailable"));
    const response = await GET(request("", bearer));
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(aggregate).not.toHaveBeenCalled();
    expect(JSON.stringify(await response.json())).not.toContain(rawToken);
    expect(JSON.stringify(errorLog.mock.calls)).toEqual('[["workspace_analytics_api_unavailable"]]');
    errorLog.mockRestore();
  });

  it("fails closed on store errors without exposing the credential or error message", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    aggregate.mockRejectedValueOnce(new Error("sensitive database detail"));
    const response = await GET(request("", bearer));
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = JSON.stringify(await response.json());
    expect(body).not.toContain(rawToken);
    expect(body).not.toContain("sensitive database detail");
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(rawToken);
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain("sensitive database detail");
    errorLog.mockRestore();
  });
});
