import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import {
  acceptInvitationForExistingUser,
  acceptInvitationForNewUser,
  createInvitationToken,
  getInvitationByToken,
  invitationStatus,
  invitationTokenHash,
} from "./invitations";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("one-time workspace invitations", () => {
  it("generates a random token but stores only its SHA-256 digest", () => {
    const token = createInvitationToken();
    expect(token).toMatch(/^aui_[A-Za-z0-9_-]{43}$/);
    expect(invitationTokenHash(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(invitationTokenHash(token)).not.toContain(token);
  });

  it("reports lifecycle state and never returns the token or hash in preview", async () => {
    const token = createInvitationToken();
    query.mockResolvedValueOnce([{ id: "i", workspace_id: "w", workspace_name: "Aureum", email: "invited@example.com", role: "member", expires_at: "2099-01-01T00:00:00Z", accepted_at: null, revoked_at: null }]);
    const preview = await getInvitationByToken(token);
    expect(preview).toEqual({ workspace: { name: "Aureum" }, invitation: { email: "invited@example.com", role: "member", expiresAt: "2099-01-01T00:00:00Z", status: "pending" } });
    expect(JSON.stringify(preview)).not.toContain(token);
    expect(query.mock.calls[0][1]).toEqual([invitationTokenHash(token)]);
    expect(invitationStatus({ expires_at: "2000-01-01T00:00:00Z", accepted_at: null, revoked_at: null })).toBe("expired");
    expect(invitationStatus({ expires_at: "2099-01-01T00:00:00Z", accepted_at: null, revoked_at: "2026-01-01" })).toBe("revoked");
  });

  it("claims an invitation, creates a user and membership within one SQL statement", async () => {
    const token = createInvitationToken();
    query.mockResolvedValueOnce([{ user_id: "user-1", workspace_id: "workspace-1", role: "admin" }]);
    expect(await acceptInvitationForNewUser(token, { name: "New User", email: " NEW@EXAMPLE.COM ", passwordHash: "hash" }))
      .toEqual({ ok: true, userId: "user-1", workspaceId: "workspace-1", role: "admin" });
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("UPDATE chatbot_workspace_invitations i SET accepted_at = now()");
    expect(sql).toContain("i.expires_at > now()");
    expect(sql).toContain("INSERT INTO chatbot_users");
    expect(sql).toContain("INSERT INTO chatbot_workspace_members");
    expect(sql).toContain("'team.invitation.accepted'");
    expect(sql).toContain("FROM member JOIN logged ON true");
    expect(args).toEqual([invitationTokenHash(token), "New User", "new@example.com", "hash"]);
  });

  it("requires the existing signed-in account email and blocks existing membership in the atomic claim", async () => {
    const token = createInvitationToken();
    query.mockResolvedValueOnce([{ user_id: "user-1", workspace_id: "workspace-1", role: "member" }]);
    expect(await acceptInvitationForExistingUser(token, "user-1", "User@Example.com"))
      .toMatchObject({ ok: true, workspaceId: "workspace-1" });
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("i.email = $3");
    expect(sql).toContain("u.id = $2 AND lower(u.email) = $3");
    expect(sql).toContain("NOT EXISTS (SELECT 1 FROM chatbot_workspace_members");
    expect(sql).toContain("UPDATE chatbot_users u SET workspace_id");
    expect(sql).not.toContain("ON CONFLICT (user_id, workspace_id) DO NOTHING");
    expect(sql).toContain("FROM member JOIN active ON active.id = member.user_id JOIN logged ON true");
    expect(args).toEqual([invitationTokenHash(token), "user-1", "user@example.com"]);
  });

  it("rolls back a concurrent membership conflict instead of accepting without a membership", async () => {
    const token = createInvitationToken();
    query.mockRejectedValueOnce(Object.assign(new Error("unique membership"), { code: "23505" }))
      .mockResolvedValueOnce([{
        id: "invite-1", workspace_id: "workspace-1", workspace_name: "Aureum",
        email: "user@example.com", role: "member", expires_at: "2099-01-01T00:00:00Z",
        accepted_at: null, revoked_at: null,
      }])
      .mockResolvedValueOnce([{ exists: 1 }]);
    expect(await acceptInvitationForExistingUser(token, "user-1", "user@example.com"))
      .toEqual({ ok: false, reason: "already_member" });
    expect(query.mock.calls[0][0]).not.toContain("ON CONFLICT (user_id, workspace_id) DO NOTHING");
    expect(query.mock.calls[0][0]).toContain("FROM member JOIN active ON active.id = member.user_id JOIN logged ON true");
  });

  it("does not create a user for a consumed token and reports expiration", async () => {
    const token = createInvitationToken();
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "i", workspace_id: "w", workspace_name: "Aureum", email: "new@example.com", role: "member", expires_at: "2000-01-01T00:00:00Z", accepted_at: null, revoked_at: null }]);
    expect(await acceptInvitationForNewUser(token, { name: "New", email: "new@example.com", passwordHash: "hash" }))
      .toEqual({ ok: false, reason: "expired" });
    expect(query).toHaveBeenCalledTimes(2);
  });
});
