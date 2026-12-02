import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { findUserByEmail, getCurrentWorkspaceMembership } from "./db";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("current workspace membership", () => {
  it("joins a current membership to the requested workspace and returns its role", async () => {
    query.mockResolvedValueOnce([{
      id: "ws-1", name: "Aureum", slug: "aureum", created_at: "2026-12-01", role: "admin",
    }]);
    expect(await getCurrentWorkspaceMembership("user-1", "ws-1")).toEqual({
      workspaceId: "ws-1", workspaceName: "Aureum", role: "admin",
      workspace: { id: "ws-1", name: "Aureum", slug: "aureum", created_at: "2026-12-01" },
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("member.user_id = $1 AND member.workspace_id = $2"),
      ["user-1", "ws-1"],
    );
  });

  it("returns null when a membership was removed", async () => {
    query.mockResolvedValueOnce([]);
    expect(await getCurrentWorkspaceMembership("user-1", "ws-1")).toBeNull();
  });
});

describe("case-insensitive email identity", () => {
  it("finds a unique legacy mixed-case account", async () => {
    const user = { id: "user-1", email: "Aly@Example.com" };
    query.mockResolvedValueOnce([user]);
    expect(await findUserByEmail("aly@example.com")).toEqual(user);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("LOWER(email) = LOWER($1) LIMIT 2"),
      ["aly@example.com"],
    );
  });

  it("fails closed rather than selecting an ambiguous case variant", async () => {
    query.mockResolvedValueOnce([
      { id: "user-1", email: "Aly@example.com" },
      { id: "user-2", email: "aly@example.com" },
    ]);
    await expect(findUserByEmail("ALY@example.com")).rejects.toThrow("Ambiguous email identity.");
  });
});
