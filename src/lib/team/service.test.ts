import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { changeTeamMemberRole, createTeamInvitation, listTeam, removeTeamMember } from "./service";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("Team access", () => {
  it("denies a revoked member before reading roster or invitations", async () => {
    query.mockResolvedValueOnce([]);
    expect(await listTeam("workspace-a", "revoked")).toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][0]).toContain("m.user_id = $2");
  });

  it("reports management permissions without allowing owner removal", async () => {
    query
      .mockResolvedValueOnce([{ role: "owner", workspace_id: "workspace-a", workspace_name: "Aureum" }])
      .mockResolvedValueOnce([
        { id: "owner-1", name: "Owner", email: "owner@example.com", role: "owner", joined_at: "2026-12-01T00:00:00Z" },
        { id: "member-1", name: "Member", email: "member@example.com", role: "member", joined_at: "2026-12-02T00:00:00Z" },
      ])
      .mockResolvedValueOnce([]);
    const team = await listTeam("workspace-a", "owner-1");
    expect(team?.permissions.inviteRoles).toEqual(["admin", "member"]);
    expect(team?.members[0]).toMatchObject({ role: "owner", canChangeRole: false, canRemove: false });
    expect(team?.members[1]).toMatchObject({ role: "member", canChangeRole: true, canRemove: true });
    expect(query.mock.calls[1][0]).toContain("actor.workspace_id = $1");
  });

  it("keeps pending invitations invisible to ordinary members", async () => {
    query
      .mockResolvedValueOnce([{ role: "member", workspace_id: "workspace-a", workspace_name: "Aureum" }])
      .mockResolvedValueOnce([]);
    const team = await listTeam("workspace-a", "member-1");
    expect(team?.invitations).toEqual([]);
    expect(team?.permissions.inviteRoles).toEqual([]);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("checks current actor and target membership inside invite and removal statements", async () => {
    query.mockResolvedValueOnce([{ id: "invite-1", email: "new@example.com", role: "member", created_at: "2026-12-02T00:00:00Z", expires_at: "2026-12-09T00:00:00Z" }]);
    const created = await createTeamInvitation("workspace-a", "owner-1", "new@example.com", "member");
    expect(created?.token).toMatch(/^aui_[A-Za-z0-9_-]{43}$/);
    const [inviteSql, inviteArgs] = query.mock.calls[0] as [string, unknown[]];
    expect(inviteSql).toContain("actor.workspace_id = $1");
    expect(inviteSql).toContain("NOT EXISTS");
    expect(inviteSql).toContain("ON CONFLICT (workspace_id, email)");
    expect(inviteSql).toContain("'team.invitation.issued'");
    expect(inviteSql).toContain("FROM changed JOIN logged ON true");
    expect(inviteArgs[4]).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(inviteArgs)).not.toContain(created?.token);

    query.mockResolvedValueOnce([]);
    expect(await removeTeamMember("workspace-a", "admin-1", "owner-1")).toBe(false);
    const [deleteSql] = query.mock.calls[1] as [string];
    expect(deleteSql).toContain("target.role <> 'owner'");
    expect(deleteSql).toContain("target.user_id <> $2");
    expect(deleteSql).toContain("actor.role = 'admin' AND target.role = 'member'");
    expect(deleteSql).toContain("'team.member.removed'");
    expect(deleteSql).toContain("FROM changed JOIN logged ON true");
  });

  it("permits role edits only for a current owner and never on an owner row", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    expect(await changeTeamMemberRole("workspace-a", "admin-1", "owner-1", "member")).toBeNull();
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("actor.role = 'owner'");
    expect(sql).toContain("target.role <> 'owner'");
    expect(sql).toContain("target.user_id <> $2");
    expect(args).toEqual(["workspace-a", "admin-1", "owner-1", "member"]);
  });
});

describe("team access removes old token authority", () => {
  it("rotates the membership epoch and atomically revokes all creator tokens on downgrade", async () => {
    query.mockResolvedValueOnce([{ id: "admin-1", name: "Admin", email: "admin@example.com", role: "member", joined_at: "2026-12-01" }]);
    expect(await changeTeamMemberRole("workspace-a", "owner-1", "admin-1", "member"))
      .toMatchObject({ role: "member" });
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain("token_epoch = CASE WHEN $4");
    expect(sql).toContain("gen_random_uuid()");
    expect(sql).toContain("token.created_by = $3 AND token.revoked_at IS NULL");
    expect(sql).toContain("EXISTS (SELECT 1 FROM changed WHERE role = 'member')");
    expect(sql).toContain("'api_key.revoked', 'workspace_token'");
    expect(sql).toContain("SELECT count(*) FROM logged_tokens");
  });

  it("revokes creator tokens with audit rows in the same member removal statement", async () => {
    query.mockResolvedValueOnce([{ user_id: "admin-1" }]);
    expect(await removeTeamMember("workspace-a", "owner-1", "admin-1")).toBe(true);
    const [sql] = query.mock.calls[0] as [string];
    expect(sql).toContain("DELETE FROM chatbot_workspace_members");
    expect(sql).toContain("token.created_by = $3 AND token.revoked_at IS NULL");
    expect(sql).toContain("'api_key.revoked', 'workspace_token'");
    expect(sql).toContain("SELECT count(*) FROM logged_tokens");
  });
});

describe("idempotent role changes", () => {
  it("returns the current authorized member row without creating an event", async () => {
    query.mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "member-1", name: "Member", email: "member@example.com", role: "member", joined_at: "2026-12-02" }]);
    expect(await changeTeamMemberRole("workspace-a", "owner-1", "member-1", "member"))
      .toMatchObject({ id: "member-1", role: "member" });
    expect(query.mock.calls[0][0]).toContain("target.role IS DISTINCT FROM $4");
    expect(query.mock.calls[1][0]).toContain("target.role = $4");
    expect(query.mock.calls[1][0]).not.toContain("INSERT INTO chatbot_workspace_activity");
  });
});
