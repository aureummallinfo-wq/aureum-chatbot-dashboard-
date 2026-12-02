import { beforeEach, describe, expect, it, vi } from "vitest";
import { getIdentitySession, createSession } from "@/lib/auth/session";
import { listUserWorkspaces, switchUserWorkspace } from "@/lib/team/workspaces";
import { GET, POST } from "./route";

vi.mock("@/lib/auth/session", () => ({ getIdentitySession: vi.fn(), createSession: vi.fn() }));
vi.mock("@/lib/team/workspaces", () => ({
  listUserWorkspaces: vi.fn(),
  switchUserWorkspace: vi.fn(),
}));

const workspaceId = "00000000-0000-4000-8000-000000000001";
const workspaces = [{ id: workspaceId, name: "Aureum", slug: "aureum", role: "owner" }];
function request(body: string, headers: Record<string, string> = {}) {
  return new Request("https://dashboard.example/api/dashboard/workspaces", {
    method: "POST",
    headers: { origin: "https://dashboard.example", "content-type": "application/json", ...headers },
    body,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getIdentitySession).mockResolvedValue({
    userId: "user-1", workspaceId, role: "owner",
  } as never);
  vi.mocked(listUserWorkspaces).mockResolvedValue(workspaces as never);
  vi.mocked(switchUserWorkspace).mockResolvedValue(workspaces[0] as never);
});

describe("workspace list and switch", () => {
  it("lists memberships without exposing an inactive revoked workspace", async () => {
    vi.mocked(getIdentitySession).mockResolvedValue({
      userId: "user-1", workspaceId: "revoked", role: "",
    } as never);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ workspaces, activeWorkspaceId: null });
    expect(listUserWorkspaces).toHaveBeenCalledWith("user-1");
  });

  it("rejects an anonymous list", async () => {
    vi.mocked(getIdentitySession).mockResolvedValue(undefined);
    expect((await GET()).status).toBe(401);
  });

  it("switches to a live membership and reissues the session", async () => {
    const response = await POST(request(JSON.stringify({ workspaceId })));
    expect(response.status).toBe(200);
    expect(switchUserWorkspace).toHaveBeenCalledWith("user-1", workspaceId);
    expect(createSession).toHaveBeenCalledWith("user-1", "owner", workspaceId);
  });

  it("rejects non-members and does not reissue a session", async () => {
    vi.mocked(switchUserWorkspace).mockResolvedValue(null);
    const response = await POST(request(JSON.stringify({ workspaceId })));
    expect(response.status).toBe(403);
    expect(createSession).not.toHaveBeenCalled();
  });

  it.each([
    [JSON.stringify({ workspaceId }), { origin: "https://other.example" }, 403],
    [JSON.stringify({ workspaceId, role: "owner" }), {}, 400],
    [JSON.stringify({ workspaceId: "invalid" }), {}, 400],
    ["{", {}, 400],
  ])("rejects malformed or cross-origin switch", async (body, headers, status) => {
    expect((await POST(request(body, headers))).status).toBe(status);
    expect(switchUserWorkspace).not.toHaveBeenCalled();
  });

  it("rejects oversized JSON", async () => {
    const response = await POST(request(JSON.stringify({ workspaceId, padding: "x".repeat(1100) })));
    expect(response.status).toBe(413);
  });
});
