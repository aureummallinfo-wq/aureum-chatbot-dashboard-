import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { listWorkspaceActivity } from "./service";
import { parseActivityFilters, encodeActivityCursor } from "./input";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();
const workspace = "135b067e-d616-4fc0-a818-784e331fb394";
const owner = "4d458488-68a3-49d5-b9e3-ed01148f1d8e";
const firstId = "49ead1af-07a7-4e9e-b3ce-5d8c077836ca";
const secondId = "d419e073-1e4c-47af-b54e-6b886c16d403";
const first = {
  id: firstId, action: "team.invitation.issued", resourceType: "invitation",
  resourceId: "274e07e8-2aa0-4956-98a5-5ed5dd5be48e",
  actor: { id: owner, name: "Owner" }, details: { toRole: "member" },
  occurredAt: "2026-12-03T10:11:12.123456+00:00",
};
const second = { ...first, id: secondId, occurredAt: "2026-12-03T10:11:12.123455+00:00" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("workspace activity read", () => {
  it("requires a fresh owner/admin membership within the same SQL snapshot", async () => {
    query.mockResolvedValueOnce([]);
    expect(await listWorkspaceActivity(workspace, owner, { limit: 30 })).toBeNull();
    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain("FROM chatbot_workspace_members");
    expect(sql).toContain("role IN ('owner', 'admin')");
    expect(sql).toContain("activity.workspace_id = $1 AND EXISTS (SELECT 1 FROM access)");
    expect(sql).toContain("FROM access");
    expect(values).toEqual([workspace, owner, 31]);
  });

  it("pages by exact timestamp and UUID with every filter parameterized", async () => {
    query.mockResolvedValueOnce({ length: 1, 0: { events: [first, second], actors: [{ id: owner, name: "Owner" }] } });
    const filters = parseActivityFilters(new URLSearchParams({
      limit: "1", action: "team.invitation.issued", resource: "invitation",
      actor: owner, from: "2026-12-01", to: "2026-12-03",
    }));
    const result = await listWorkspaceActivity(workspace, owner, filters);
    expect(result?.events).toEqual([first]);
    expect(result?.nextCursor).toBe(encodeActivityCursor(first.occurredAt, first.id));
    expect(result?.filters.actors).toEqual([{ id: owner, name: "Owner" }]);
    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain("ORDER BY activity.occurred_at DESC, activity.id DESC");
    expect(sql).toContain("activity.action = $3::text");
    expect(sql).toContain("activity.actor_user_id = $4::uuid");
    expect(sql).toContain("activity.resource_type = $5::text");
    expect(values).toEqual([workspace, owner, "team.invitation.issued", owner, "invitation", filters.from, filters.to, 2]);
  });

  it("uses the precise cursor tuple on subsequent pages", async () => {
    query.mockResolvedValueOnce([{ events: [second], actors: [] }]);
    const filters = parseActivityFilters(new URLSearchParams({ cursor: encodeActivityCursor(first.occurredAt, first.id) }));
    const result = await listWorkspaceActivity(workspace, owner, filters);
    expect(result?.nextCursor).toBeNull();
    const [sql, values] = query.mock.calls[0];
    expect(sql).toContain("(activity.occurred_at, activity.id) < ($3::timestamptz, $4::uuid)");
    expect(values).toEqual([workspace, owner, first.occurredAt, first.id, 31]);
  });
});
