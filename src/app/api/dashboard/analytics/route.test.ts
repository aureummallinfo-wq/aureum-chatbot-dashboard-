import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { getWidgetAnalyticsStore } from "@/lib/analytics/widget-store";
import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ ensureWidgetTablesOnce: vi.fn() }));
vi.mock("@/lib/analytics/widget-store", () => ({ getWidgetAnalyticsStore: vi.fn() }));

const aggregate = vi.fn();
const request = (query = "") => new Request(`https://dashboard.test/api/dashboard/analytics${query}`);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ workspaceId: "ws-1", userId: "user-1", role: "owner" } as never);
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue(undefined);
  vi.mocked(getWidgetAnalyticsStore).mockReturnValue({ aggregate } as never);
  aggregate.mockResolvedValue({ conversationDays: [], messageDays: [] });
});

describe("GET dashboard analytics", () => {
  it("returns a scoped aggregate response with no private content", async () => {
    const response = await GET(request("?windowDays=7"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.window.days).toBe(7);
    expect(body.trend).toHaveLength(7);
    expect(body.summary.conversationsStarted).toBe(0);
    expect(body.coverage).toEqual({
      channel: "website", lead: "unavailable", crm: "unavailable", cost: "unavailable",
    });
    expect(aggregate).toHaveBeenCalledWith(expect.objectContaining({
      workspaceId: "ws-1",
      from: expect.any(Date),
      to: expect.any(Date),
    }));
    expect(JSON.stringify(body)).not.toMatch(/content|visitorId|conversationId|email|phone/i);
  });

  it("requires a workspace session before accessing data", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    const response = await GET(request("?windowDays=7"));
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(ensureWidgetTablesOnce).not.toHaveBeenCalled();
    expect(aggregate).not.toHaveBeenCalled();
  });

  it.each(["?windowDays=1", "?windowDays=7&windowDays=90", "?windowDays=7.0", "?windowDays="])(
    "rejects invalid window %s before querying",
    async (query) => {
      const response = await GET(request(query));
      expect(response.status).toBe(400);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(aggregate).not.toHaveBeenCalled();
    },
  );

  it("reports database failure without exposing implementation details", async () => {
    aggregate.mockRejectedValueOnce(new Error("private connection string"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await GET(request());
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "Analytics data is temporarily unavailable." });
      expect(log).toHaveBeenCalledWith("dashboard_analytics_unavailable", { error: "Error" });
    } finally {
      log.mockRestore();
    }
  });
});
