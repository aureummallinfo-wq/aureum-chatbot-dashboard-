import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, getIdentitySession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { acceptInvitationForExistingUser } from "@/lib/team/invitations";
import { POST } from "./route";

vi.mock("@/lib/auth/session", () => ({ getIdentitySession: vi.fn(), createSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/team/invitations", () => ({ acceptInvitationForExistingUser: vi.fn() }));
const query = vi.fn();
const context = { params: Promise.resolve({ token: "aui_" + "x".repeat(43) }) };
const request = (origin = "https://dashboard.example.com") => new Request(
  "https://dashboard.example.com/api/invite/aui_" + "x".repeat(43) + "/accept",
  { method: "POST", headers: { origin } },
);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getIdentitySession).mockResolvedValue({ userId: "user-1", workspaceId: "old-workspace" } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  query.mockResolvedValue([{ email: "Person@Example.com" }]);
});

describe("existing-user invitation acceptance", () => {
  it("uses identity-only session and requires the invited email atomically", async () => {
    vi.mocked(acceptInvitationForExistingUser).mockResolvedValueOnce({ ok: true, userId: "user-1", workspaceId: "new-workspace", role: "member" });
    const response = await POST(request(), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(acceptInvitationForExistingUser).toHaveBeenCalledWith("aui_" + "x".repeat(43), "user-1", "Person@Example.com");
    expect(createSession).toHaveBeenCalledWith("user-1", "member", "new-workspace");
  });

  it("denies an unauthenticated request without consuming the token", async () => {
    vi.mocked(getIdentitySession).mockResolvedValueOnce(undefined);
    expect((await POST(request(), context)).status).toBe(401);
    expect(acceptInvitationForExistingUser).not.toHaveBeenCalled();
  });

  it("denies wrong email and cross-origin without changing session", async () => {
    vi.mocked(acceptInvitationForExistingUser).mockResolvedValueOnce({ ok: false, reason: "email_mismatch" });
    expect((await POST(request(), context)).status).toBe(403);
    expect((await POST(request("https://evil.example"), context)).status).toBe(403);
    expect(createSession).not.toHaveBeenCalled();
  });
});
