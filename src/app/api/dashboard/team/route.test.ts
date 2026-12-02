import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { createTeamInvitation, listTeam, teamActor } from "@/lib/team/service";
import { GET } from "./route";
import { POST } from "./invitations/route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/team/service", () => ({
  createTeamInvitation: vi.fn(),
  listTeam: vi.fn(),
  teamActor: vi.fn(),
  inviteRolesFor: (role: string) => role === "owner" ? ["admin", "member"] : role === "admin" ? ["member"] : [],
}));

function inviteRequest(body: unknown, origin = "https://dashboard.example.com") {
  return new Request("https://dashboard.example.com/api/dashboard/team", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ userId: "user-1", workspaceId: "workspace-1" } as never);
  vi.mocked(teamActor).mockResolvedValue({ role: "owner", workspace_id: "workspace-1", workspace_name: "Aureum" });
});

describe("Team routes", () => {
  it("denies missing session without reading roster", async () => {
    vi.mocked(getSession).mockResolvedValue(undefined);
    expect((await GET()).status).toBe(401);
    expect((await POST(inviteRequest({ email: "new@example.com", role: "member" }))).status).toBe(401);
    expect(listTeam).not.toHaveBeenCalled();
    expect(createTeamInvitation).not.toHaveBeenCalled();
  });

  it("returns a scoped roster with no-store and denies revoked membership", async () => {
    vi.mocked(listTeam).mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(403);
    vi.mocked(listTeam).mockResolvedValueOnce({ workspace: { id: "workspace-1", name: "Aureum" }, membership: { role: "owner" }, members: [], invitations: [], permissions: { inviteRoles: ["admin", "member"] } });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(listTeam).toHaveBeenCalledWith("workspace-1", "user-1");
  });

  it("allows only live owner/admin invitation roles and reveals the link once", async () => {
    vi.mocked(teamActor).mockResolvedValueOnce({ role: "member", workspace_id: "workspace-1", workspace_name: "Aureum" });
    expect((await POST(inviteRequest({ email: "new@example.com", role: "admin" }))).status).toBe(403);
    expect(createTeamInvitation).not.toHaveBeenCalled();
    vi.mocked(createTeamInvitation).mockResolvedValueOnce({
      invitation: { id: "invite-1", email: "new@example.com", role: "member", createdAt: "now", expiresAt: "later", status: "pending", canRevoke: true },
      token: "aui_" + "x".repeat(43),
    });
    const response = await POST(inviteRequest({ email: " NEW@EXAMPLE.COM ", role: "member" }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ inviteUrl: "https://dashboard.example.com/invite/aui_" + "x".repeat(43) });
    expect(createTeamInvitation).toHaveBeenCalledWith("workspace-1", "user-1", "new@example.com", "member");
  });

  it("rejects cross-site requests and extra fields before database mutation", async () => {
    expect((await POST(inviteRequest({ email: "new@example.com", role: "member" }, "https://evil.example"))).status).toBe(403);
    expect((await POST(inviteRequest({ email: "new@example.com", role: "member", extra: "x" }))).status).toBe(400);
    expect(createTeamInvitation).not.toHaveBeenCalled();
  });
});
