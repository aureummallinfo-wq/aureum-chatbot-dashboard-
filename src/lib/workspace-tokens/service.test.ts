import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import {
  createWorkspaceApiToken, listWorkspaceApiTokens, revokeWorkspaceApiToken,
  rotateWorkspaceApiToken, validateWorkspaceApiToken,
} from "./service";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();
const tokenRow = {
  id: "6637e524-6ca0-487b-a0d9-70560b1b08d2",
  name: "BI export",
  token_prefix: "aur_live_ABCDEFGH",
  scope: "analytics:read",
  created_by_name: "Owner",
  created_at: "2026-12-03T00:00:00Z",
  expires_at: "2027-01-03T00:00:00Z",
  last_used_at: null,
  revoked_at: null,
  rotated_from_id: null,
  creator_has_access: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("workspace token lifecycle", () => {
  it("generates 256-bit secrets, persists only SHA-256 digests, and appends an atomic audit row", async () => {
    query.mockResolvedValueOnce([{ authorized: true, token: tokenRow }]);
    const result = await createWorkspaceApiToken("workspace-a", "owner-a", {
      name: "BI export", scope: "analytics:read", expiresAt: "2027-01-03T00:00:00Z",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.secret).toMatch(/^aur_live_[A-Za-z0-9_-]{43}$/);
    expect(result.value.token).toMatchObject({ id: tokenRow.id, prefix: tokenRow.token_prefix, creatorHasAccess: true });
    expect(result.value.token).not.toHaveProperty("tokenHash");
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("m.role IN ('owner', 'admin')");
    expect(sql).toContain("INSERT INTO chatbot_workspace_activity");
    expect(sql).toContain("'api_key.created'");
    expect(sql).toContain("'{}'::jsonb");
    expect(params[5]).toBe(createHash("sha256").update(result.value.secret).digest("hex"));
    expect(params[6]).toBe(result.value.secret.slice(0, 17));
    expect(JSON.stringify(params)).not.toContain(result.value.secret);
    expect(sql).not.toContain(result.value.secret);
  });

  it("rotates by issuing a linked replacement without revoking the old token", async () => {
    query.mockResolvedValueOnce([{ authorized: true, existing: true, token: { ...tokenRow, rotated_from_id: "old-id" } }]);
    const result = await rotateWorkspaceApiToken("workspace-a", "owner-a", "old-id", "2027-01-03T00:00:00Z");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.token).toMatchObject({ rotatedFromId: "old-id", creatorHasAccess: true });
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain("FOR UPDATE OF old");
    expect(sql).toContain("rotated_from_id");
    expect(sql).toContain("access.creator_epoch");
    expect(sql).toContain("'api_key.rotated'");
    expect(sql).not.toContain("UPDATE chatbot_workspace_tokens old SET revoked_at");
  });

  it("revokes within a workspace and records the event in the same statement", async () => {
    query.mockResolvedValueOnce([{ authorized: true, existing: true, token: { ...tokenRow, revoked_at: "2026-12-04T00:00:00Z" } }]);
    const result = await revokeWorkspaceApiToken("workspace-a", "owner-a", tokenRow.id);
    expect(result).toMatchObject({ ok: true, value: { revokedAt: "2026-12-04T00:00:00.000Z" } });
    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("token.workspace_id = $1 AND token.id = $3");
    expect(sql).toContain("EXISTS (SELECT 1 FROM access)");
    expect(sql).toContain("'api_key.revoked'");
    expect(sql).toContain("FROM revoked RETURNING id");
    expect(params).toEqual(["workspace-a", "owner-a", tokenRow.id]);
  });

  it("denies changed membership, hides other workspaces, and never returns a secret on denial", async () => {
    query.mockResolvedValueOnce([{ role: null, tokens: [] }]);
    expect(await listWorkspaceApiTokens("workspace-a", "downgraded")).toBeNull();
    query.mockResolvedValueOnce([{ authorized: false, token: null }]);
    expect(await createWorkspaceApiToken("workspace-a", "downgraded", {
      name: "BI export", scope: "analytics:read", expiresAt: "2027-01-03T00:00:00Z",
    })).toEqual({ ok: false, reason: "forbidden" });
  });

  it("marks old-epoch creators inactive even if they regain admin role", async () => {
    query.mockResolvedValueOnce([{ role: "owner", tokens: [{ ...tokenRow, creator_has_access: false }] }]);
    const list = await listWorkspaceApiTokens("workspace-a", "owner-a");
    expect(list?.tokens[0]).toMatchObject({ creatorHasAccess: false });
    expect(query.mock.calls[0][0]).toContain("creator_access.token_epoch = token.creator_epoch");
  });

  it("rejects malformed or revoked credentials and updates usage only on a valid match", async () => {
    expect(await validateWorkspaceApiToken("bad", "analytics:read")).toBeNull();
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce([]);
    const candidate = "aur_live_" + "A".repeat(43);
    expect(await validateWorkspaceApiToken(candidate, "analytics:read")).toBeNull();
    expect(query.mock.calls[0][0]).toContain("token.revoked_at IS NULL AND token.expires_at > clock_timestamp()");
    expect(query.mock.calls[0][0]).toContain("creator_access.token_epoch = token.creator_epoch");
    query.mockResolvedValueOnce([{ token_id: tokenRow.id, workspace_id: "workspace-a" }]);
    expect(await validateWorkspaceApiToken(candidate, "analytics:read"))
      .toEqual({ tokenId: tokenRow.id, workspaceId: "workspace-a" });
    expect(query.mock.calls[1][1][0]).toBe(createHash("sha256").update(candidate).digest("hex"));
  });
});
