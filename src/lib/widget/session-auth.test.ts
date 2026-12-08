import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { claimWidgetTurn, verifiedWidgetSession } from "./session-auth";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/sessions/service", async () => {
  const { createHash } = await import("node:crypto");
  return { hashSessionToken: (value: string) => createHash("sha256").update(value).digest("hex") };
});

const query = vi.fn();
const token = "z".repeat(43);
const conversationId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";
const workspaceKey = "pk_" + "a".repeat(32);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  query.mockResolvedValue([]);
});

describe("widget bearer authorization", () => {
  it("looks up only a workspace-linked canonical session by token hash", async () => {
    await verifiedWidgetSession({ workspaceKey, conversationId, sessionToken: token });
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("widget.canonical_conversation_id");
    expect(sql).toContain("workspace.public_key = $2");
    expect(sql).toContain("canonical.status = 'active'");
    expect(params[0]).toBe(conversationId);
    expect(params[1]).toBe(workspaceKey);
    expect(params[2]).toMatch(/^[0-9a-f]{64}$/);
    expect(params[2]).not.toBe(token);
  });

  it("atomically bounds and claims widget turns before model work", async () => {
    query.mockResolvedValueOnce([{ admission_state: "claimed" }]);
    const turnId = "33333333-3333-4333-8333-333333333333";
    expect(await claimWidgetTurn({ workspaceId, conversationId, sessionToken: token, turnId, requestFingerprint: "fp_test" })).toBe("claimed");
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("chat_turn_count < $6");
    expect(sql).toContain("last_turn_claimed_at");
    expect(sql).toContain("interval '3 seconds'");
    expect(params[0]).toBe(conversationId);
    expect(params[1]).toBe(workspaceId);
    expect(params[2]).not.toBe(token);
    expect(params[3]).toBe(turnId);
    expect(params[4]).toBe("fp_test");
    expect(params[5]).toBe(40);
  });
});


