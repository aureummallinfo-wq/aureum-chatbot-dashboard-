import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import {
  getSettingsSnapshot,
  updateProfileName,
  updateWorkspaceName,
} from "./service";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("workspace settings queries", () => {
  it("denies a stale session with no current workspace membership before reading any profile or roster", async () => {
    query.mockResolvedValueOnce([]);
    expect(await getSettingsSnapshot("ws-1", "user-1")).toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("viewer.user_id = $2"),
      ["ws-1", "user-1"],
    );
  });

  it("reads only scoped workspace, self profile, and scoped roster without password hashes", async () => {
    query
      .mockResolvedValueOnce([{ id: "ws-1", name: "Aureum", slug: "aureum-1", role: "owner", password_hash: "secret" }])
      .mockResolvedValueOnce([{ id: "user-1", name: "A", email: "a@example.com", password_hash: "secret" }])
      .mockResolvedValueOnce([{ id: "user-1", name: "A", email: "a@example.com", role: "owner", joined_at: new Date("2026-12-01T00:00:00Z"), password_hash: "secret" }]);

    const result = await getSettingsSnapshot("ws-1", "user-1");
    expect(result).toEqual({
      workspace: { id: "ws-1", name: "Aureum", slug: "aureum-1" },
      profile: { id: "user-1", name: "A", email: "a@example.com" },
      membership: { role: "owner" },
      members: [{
        id: "user-1", name: "A", email: "a@example.com", role: "owner",
        joinedAt: "2026-12-01T00:00:00.000Z",
      }],
    });
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(query.mock.calls[0]).toEqual([expect.stringContaining("WHERE w.id = $1"), ["ws-1", "user-1"]]);
    expect(query.mock.calls[1]).toEqual([expect.stringContaining("WHERE u.id = $2"), ["ws-1", "user-1"]]);
    expect(query.mock.calls[2]).toEqual([expect.stringContaining("WHERE wm.workspace_id = $1"), ["ws-1"]]);
  });

  it("requires current owner/admin membership in the workspace UPDATE itself and preserves slug", async () => {
    query.mockResolvedValueOnce([{ id: "ws-1", name: "New name", slug: "old-slug" }]);
    expect(await updateWorkspaceName("ws-1", "user-1", "New name")).toEqual({
      id: "ws-1", name: "New name", slug: "old-slug",
    });
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("viewer.role IN ('owner', 'admin')");
    expect(sql).toContain("viewer.user_id = $2");
    expect(sql).toContain("viewer.workspace_id = w.id");
    expect(sql).not.toMatch(/SET\s+slug/i);
    expect(args).toEqual(["ws-1", "user-1", "New name"]);
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect(await updateWorkspaceName("ws-1", "revoked", "New name")).toBeNull();
  });

  it("updates only the session user and requires live membership for profile", async () => {
    query.mockResolvedValueOnce([{ id: "user-1", name: "New name", email: "a@example.com" }]);
    expect(await updateProfileName("ws-1", "user-1", "New name")).toEqual({
      id: "user-1", name: "New name", email: "a@example.com",
    });
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("WHERE u.id = $2");
    expect(sql).toContain("viewer.workspace_id = $1");
    expect(sql).toContain("viewer.user_id = u.id");
    expect(sql).not.toMatch(/SET\s+(?:email|password_hash)/i);
    expect(args).toEqual(["ws-1", "user-1", "New name"]);
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect(await updateProfileName("ws-1", "revoked", "New name")).toBeNull();
  });
});

describe("workspace member authorization", () => {
  it("denies a member workspace rename when the database UPDATE returns no authorized row", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect(await updateWorkspaceName("ws-1", "member-1", "New name")).toBeNull();
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("viewer.role IN ('owner', 'admin')");
    expect(args).toEqual(["ws-1", "member-1", "New name"]);
  });
});

describe("idempotent settings saves", () => {
  it("returns the authorized current workspace name without writing an activity event", async () => {
    query.mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "ws-1", name: "Aureum", slug: "aureum-1" }]);
    expect(await updateWorkspaceName("ws-1", "owner-1", "Aureum")).toEqual({
      id: "ws-1", name: "Aureum", slug: "aureum-1",
    });
    expect(query.mock.calls[0][0]).toContain("w.name IS DISTINCT FROM $3");
    expect(query.mock.calls[0][0]).toContain("FROM changed JOIN logged ON true");
    expect(query.mock.calls[1][0]).toContain("viewer.role IN ('owner', 'admin')");
    expect(query.mock.calls[1][0]).not.toContain("INSERT INTO chatbot_workspace_activity");
  });

  it("returns the authorized current profile name without a second write", async () => {
    query.mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "user-1", name: "Aly", email: "aly@example.com" }]);
    expect(await updateProfileName("ws-1", "user-1", "Aly")).toMatchObject({ name: "Aly" });
    expect(query.mock.calls[0][0]).toContain("u.name IS DISTINCT FROM $3");
    expect(query.mock.calls[1][0]).toContain("viewer.workspace_id = $1");
  });
});
