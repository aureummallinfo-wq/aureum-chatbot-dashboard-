import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { listWorkspaceActivity } from "@/lib/activity/service";
import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/activity/service", () => ({ listWorkspaceActivity: vi.fn() }));

const workspaceId = "135b067e-d616-4fc0-a818-784e331fb394";
const userId = "4d458488-68a3-49d5-b9e3-ed01148f1d8e";
const request = (query = "") => new Request("https://example.com/api/dashboard/activity" + query);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ workspaceId, userId, role: "owner" } as never);
  vi.mocked(listWorkspaceActivity).mockResolvedValue({ events: [], nextCursor: null, filters: { actors: [] } });
});

describe("GET workspace activity", () => {
  it("returns no-store data scoped to the active workspace", async () => {
    const response = await GET(request("?resource=widget"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(listWorkspaceActivity).toHaveBeenCalledWith(workspaceId, userId, { limit: 30, resource: "widget" });
  });

  it("returns 401 when signed out, 403 when downgraded, and 400 for malformed filters", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    expect((await GET(request())).status).toBe(401);
    vi.mocked(listWorkspaceActivity).mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(403);
    expect((await GET(request("?limit=500"))).status).toBe(400);
  });

  it("reports unavailable data without exposing database errors", async () => {
    vi.mocked(listWorkspaceActivity).mockRejectedValueOnce(new Error("database private detail"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("private detail");
  });
});
