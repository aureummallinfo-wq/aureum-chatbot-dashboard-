import { beforeEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { getIdentitySession, getSession } from "./session";
import { getWorkspaceById } from "./db";
import { getWorkspace } from "./workspace";

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }),
}));
vi.mock("./session", () => ({ getSession: vi.fn(), getIdentitySession: vi.fn() }));
vi.mock("./db", () => ({ getWorkspaceById: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation((path: string) => { throw new Error(`redirect:${path}`); });
  vi.mocked(getSession).mockResolvedValue({
    userId: "user-1", workspaceId: "ws-1", role: "member",
  } as never);
  vi.mocked(getWorkspaceById).mockResolvedValue({
    id: "ws-1", name: "Aureum", slug: "aureum", created_at: "2026-12-01",
  });
});

describe("dashboard page workspace", () => {
  it("uses the live session role for active members", async () => {
    expect(await getWorkspace()).toMatchObject({
      userId: "user-1", workspaceId: "ws-1", role: "member",
      workspace: { id: "ws-1", name: "Aureum" },
    });
  });

  it("sends a revoked current workspace to the recovery selector", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    vi.mocked(getIdentitySession).mockResolvedValueOnce({
      userId: "user-1", workspaceId: "ws-1",
    } as never);
    await expect(getWorkspace()).rejects.toThrow("redirect:/workspaces");
    expect(getWorkspaceById).not.toHaveBeenCalled();
  });

  it("sends an anonymous request to login", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    vi.mocked(getIdentitySession).mockResolvedValueOnce(undefined);
    await expect(getWorkspace()).rejects.toThrow("redirect:/login");
  });
});
