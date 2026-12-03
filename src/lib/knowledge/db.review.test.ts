import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { getReviewDocument, listReviewEvents, searchChunks, transitionDocument } from "./db";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("workspace knowledge publishing", () => {
  const draft = {
    workspaceId: "00000000-0000-0000-0000-000000000001",
    documentId: "00000000-0000-0000-0000-000000000002",
    actorUserId: "00000000-0000-0000-0000-000000000003",
  };

  it("uses one atomic statement for review state, event, and activity with an active independent reviewer", async () => {
    query.mockResolvedValueOnce([{ id: draft.documentId, review_status: "published", is_live: true }]);
    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const result = await transitionDocument({ ...draft, action: "publish", expiresAt });
    expect(result.ok).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("d.submitted_by <> $3::uuid");
    expect(sql).toContain("d.uploaded_by IS NULL OR d.uploaded_by <> $3::uuid");
    expect(sql).toContain("actor.role IN ('owner', 'admin')");
    expect(sql).toContain("d.review_status = 'in_review'");
    expect(sql).toContain("INSERT INTO chatbot_knowledge_review_events");
    expect(sql).toContain("INSERT INTO chatbot_workspace_activity");
    expect(sql).toContain("JOIN logged ON true");
    expect(args).toEqual([draft.workspaceId, draft.documentId, draft.actorUserId, "publish", null, expiresAt]);
    expect(sql).not.toContain(expiresAt);
  });

  it("rejects an invalid expiry or empty rejection before touching the database", async () => {
    expect(await transitionDocument({ ...draft, action: "publish", expiresAt: "yesterday" }))
      .toEqual({ ok: false, code: "invalid" });
    expect(await transitionDocument({ ...draft, action: "reject", note: "  " }))
      .toEqual({ ok: false, code: "invalid" });
    expect(query).not.toHaveBeenCalled();
  });

  it("returns a conflict after a concurrent reviewer changes the expected state", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: draft.documentId, can_manage: true }]);
    expect(await transitionDocument({ ...draft, action: "withdraw" }))
      .toEqual({ ok: false, code: "conflict" });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("does not expose full source or review notes after an admin loses membership", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect(await getReviewDocument(draft.documentId, draft.workspaceId, draft.actorUserId)).toBeNull();
    expect(await listReviewEvents(draft.workspaceId, draft.documentId, draft.actorUserId)).toEqual([]);
    expect(query.mock.calls[1][0]).toContain("u.name AS actor_name");
    expect(query.mock.calls[1][0]).toContain("JOIN chatbot_users u ON u.id = e.actor_user_id");
    for (const call of query.mock.calls) {
      expect(call[0]).toContain("chatbot_workspace_members");
      expect(call[0]).toContain("actor.role IN ('owner', 'admin')");
      expect(call[1]).toContain(draft.actorUserId);
    }
  });

  it("retrieves only live published and unexpired ready chunks for the widget and Test Lab", async () => {
    query.mockResolvedValueOnce([]);
    await searchChunks(draft.workspaceId, "Aureum opening hours");
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("d.status = 'ready' AND d.review_status = 'published'");
    expect(sql).toContain("d.expires_at > clock_timestamp()");
    expect(args[0]).toBe(draft.workspaceId);
  });
});
