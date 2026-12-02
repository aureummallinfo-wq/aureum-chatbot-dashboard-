import { beforeEach, describe, expect, it, vi } from "vitest";
import { getIdentitySession, createSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { getInvitationByToken, acceptInvitationForNewUser } from "@/lib/team/invitations";
import { POST } from "./route";

vi.mock("@/lib/auth/session", () => ({ getIdentitySession: vi.fn(), createSession: vi.fn() }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: vi.fn() }));
vi.mock("@/lib/team/invitations", () => ({
  getInvitationByToken: vi.fn(),
  acceptInvitationForNewUser: vi.fn(),
}));

const context = { params: Promise.resolve({ token: "aui_test" }) };
const valid = { name: "Aly User", email: "aly@example.com", password: "Secure@123" };
function request(body: string, headers: Record<string, string> = {}) {
  return new Request("https://dashboard.example/api/invite/aui_test/register", {
    method: "POST",
    headers: { origin: "https://dashboard.example", "content-type": "application/json", ...headers },
    body,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getIdentitySession).mockResolvedValue(undefined);
  vi.mocked(getInvitationByToken).mockResolvedValue({
    workspace: { name: "Aureum" },
    invitation: { email: "aly@example.com", role: "member", expiresAt: "2026-12-09", status: "pending" },
  } as never);
  vi.mocked(hashPassword).mockResolvedValue("hashed");
  vi.mocked(acceptInvitationForNewUser).mockResolvedValue({
    ok: true, userId: "user-1", workspaceId: "ws-1", role: "member",
  });
});

describe("invited registration", () => {
  it("creates the invited account, membership, and workspace session", async () => {
    const response = await POST(request(JSON.stringify(valid)), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(acceptInvitationForNewUser).toHaveBeenCalledWith("aui_test", {
      name: "Aly User", email: "aly@example.com", passwordHash: "hashed",
    });
    expect(createSession).toHaveBeenCalledWith("user-1", "member", "ws-1");
  });

  it("rejects wrong email before hashing", async () => {
    const response = await POST(request(JSON.stringify({ ...valid, email: "other@example.com" })), context);
    expect(response.status).toBe(403);
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("rejects used or expired invitation before hashing", async () => {
    vi.mocked(getInvitationByToken).mockResolvedValue({
      workspace: { name: "Aureum" },
      invitation: { email: "aly@example.com", role: "member", expiresAt: "2026-12-01", status: "expired" },
    } as never);
    expect((await POST(request(JSON.stringify(valid)), context)).status).toBe(410);
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("rejects signed-in accounts and asks them to accept instead", async () => {
    vi.mocked(getIdentitySession).mockResolvedValue({ userId: "user-1" } as never);
    expect((await POST(request(JSON.stringify(valid)), context)).status).toBe(409);
    expect(acceptInvitationForNewUser).not.toHaveBeenCalled();
  });

  it("reports existing account without a duplicate session", async () => {
    vi.mocked(acceptInvitationForNewUser).mockResolvedValue({ ok: false, reason: "account_exists" });
    expect((await POST(request(JSON.stringify(valid)), context)).status).toBe(409);
    expect(createSession).not.toHaveBeenCalled();
  });

  it.each([
    [JSON.stringify(valid), { origin: "https://other.example" }, 403],
    [JSON.stringify({ ...valid, extra: "unsafe" }), {}, 400],
    [JSON.stringify({ ...valid, password: "weak" }), {}, 400],
    [JSON.stringify({ ...valid, email: "not-an-email" }), {}, 400],
    ["{", {}, 400],
  ])("validates origin and bounded input", async (body, headers, status) => {
    expect((await POST(request(body, headers), context)).status).toBe(status);
    expect(acceptInvitationForNewUser).not.toHaveBeenCalled();
  });
});
