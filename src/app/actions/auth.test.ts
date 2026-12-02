import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { login } from "./auth";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import {
  findUserByEmail,
  getCurrentWorkspaceMembership,
  getUserWorkspaceId,
} from "@/lib/auth/db";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/password", () => ({ hashPassword: vi.fn(), verifyPassword: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ createSession: vi.fn(), deleteSession: vi.fn() }));
vi.mock("@/lib/auth/db", () => ({
  ensureAuthTables: vi.fn(),
  findUserByEmail: vi.fn(),
  createWorkspace: vi.fn(),
  createUser: vi.fn(),
  addWorkspaceMember: vi.fn(),
  setUserWorkspace: vi.fn(),
  getUserWorkspaceId: vi.fn(),
  getCurrentWorkspaceMembership: vi.fn(),
}));

const user = {
  id: "user-1", name: "Aly", email: "aly@example.com", password_hash: "hash",
  role: "admin", workspace_id: "ws-old",
};

function credentials(next?: string) {
  const formData = new FormData();
  formData.set("email", "aly@example.com");
  formData.set("password", "valid-password");
  if (next) formData.set("next", next);
  return formData;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findUserByEmail).mockResolvedValue(user as never);
  vi.mocked(verifyPassword).mockResolvedValue(true);
  vi.mocked(getCurrentWorkspaceMembership).mockResolvedValue({
    workspaceId: "ws-old", workspaceName: "Old", role: "member",
  } as never);
});

describe("login workspace selection", () => {
  it("uses a current membership role, not the global user role", async () => {
    await login(undefined, credentials());
    expect(getCurrentWorkspaceMembership).toHaveBeenCalledWith("user-1", "ws-old");
    expect(createSession).toHaveBeenCalledWith("user-1", "member", "ws-old");
    expect(redirect).toHaveBeenCalledWith("/");
  });

  it("falls back from a revoked preferred workspace to another current membership", async () => {
    vi.mocked(getCurrentWorkspaceMembership)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ workspaceId: "ws-new", role: "admin" } as never);
    vi.mocked(getUserWorkspaceId).mockResolvedValueOnce("ws-new");
    await login(undefined, credentials());
    expect(createSession).toHaveBeenCalledWith("user-1", "admin", "ws-new");
  });

  it("allows an identity-only session to complete an invitation when no membership remains", async () => {
    vi.mocked(getCurrentWorkspaceMembership).mockResolvedValueOnce(null);
    vi.mocked(getUserWorkspaceId).mockResolvedValueOnce(undefined);
    const invite = "/invite/aui_ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmn";
    await login(undefined, credentials(invite));
    expect(createSession).toHaveBeenCalledWith("user-1", "", "");
    expect(redirect).toHaveBeenCalledWith(invite);
  });

  it("rejects an external redirect and does not issue an identity-only session without an invite", async () => {
    vi.mocked(getCurrentWorkspaceMembership).mockResolvedValueOnce(null);
    vi.mocked(getUserWorkspaceId).mockResolvedValueOnce(undefined);
    expect(await login(undefined, credentials("//evil.example.com"))).toEqual({
      message: "No workspace found for this account.",
    });
    expect(createSession).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("ignores an unsafe redirect for a current member", async () => {
    await login(undefined, credentials("https://evil.example.com"));
    expect(createSession).toHaveBeenCalledWith("user-1", "member", "ws-old");
    expect(redirect).toHaveBeenCalledWith("/");
  });
});
