import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { listUserWorkspaces, switchUserWorkspace } from "./workspaces";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));

const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("workspace membership selection", () => {
  it("lists only the caller's current memberships", async () => {
    query.mockResolvedValue([{ id: "ws-1", name: "Aureum", slug: "aureum", role: "owner" }]);
    expect(await listUserWorkspaces("user-1")).toHaveLength(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE m.user_id = $1"),
      ["user-1"],
    );
  });

  it("switches only through a live membership in the same SQL statement", async () => {
    query.mockResolvedValue([{ id: "ws-2", name: "Second", slug: "second", role: "member" }]);
    const workspace = await switchUserWorkspace("user-1", "ws-2");
    expect(workspace?.role).toBe("member");
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/FROM eligible AS e[\s\S]*WHERE u.id = \$1/),
      ["user-1", "ws-2"],
    );
  });

  it("returns no workspace when the membership is absent", async () => {
    query.mockResolvedValue([]);
    expect(await switchUserWorkspace("user-1", "ws-other")).toBeNull();
  });
});
