import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";

export type WorkspaceRole = "owner" | "admin" | "member";

export type SettingsSnapshot = {
  workspace: { id: string; name: string; slug: string };
  profile: { id: string; name: string; email: string };
  membership: { role: WorkspaceRole };
  members: Array<{
    id: string;
    name: string;
    email: string;
    role: WorkspaceRole;
    joinedAt: string;
  }>;
};

type WorkspaceRow = SettingsSnapshot["workspace"] & { role: WorkspaceRole };
type ProfileRow = SettingsSnapshot["profile"];
type MemberRow = SettingsSnapshot["members"][number] & { joined_at: string | Date };

export async function getSettingsSnapshot(
  workspaceId: string,
  userId: string,
): Promise<SettingsSnapshot | null> {
  const db = getSqlExecutor();
  const workspaces = (await db.query(
    `SELECT w.id, w.name, w.slug, viewer.role
     FROM chatbot_workspaces AS w
     JOIN chatbot_workspace_members AS viewer
       ON viewer.workspace_id = w.id AND viewer.user_id = $2
     WHERE w.id = $1
     LIMIT 1`,
    [workspaceId, userId],
  )) as WorkspaceRow[];
  const current = workspaces[0];
  if (!current) return null;

  const profiles = (await db.query(
    `SELECT u.id, u.name, u.email
     FROM chatbot_users AS u
     JOIN chatbot_workspace_members AS viewer
       ON viewer.user_id = u.id AND viewer.workspace_id = $1
     WHERE u.id = $2
     LIMIT 1`,
    [workspaceId, userId],
  )) as ProfileRow[];
  const profile = profiles[0];
  if (!profile) return null;

  const members = (await db.query(
    `SELECT u.id, u.name, u.email, wm.role, wm.created_at AS joined_at
     FROM chatbot_workspace_members AS wm
     JOIN chatbot_users AS u ON u.id = wm.user_id
     WHERE wm.workspace_id = $1
     ORDER BY wm.created_at ASC, u.id ASC`,
    [workspaceId],
  )) as MemberRow[];

  return {
    workspace: { id: current.id, name: current.name, slug: current.slug },
    profile: { id: profile.id, name: profile.name, email: profile.email },
    membership: { role: current.role },
    members: members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      role: member.role,
      joinedAt: member.joined_at instanceof Date
        ? member.joined_at.toISOString()
        : member.joined_at,
    })),
  };
}

export async function updateWorkspaceName(
  workspaceId: string,
  userId: string,
  name: string,
): Promise<SettingsSnapshot["workspace"] | null> {
  const rows = (await getSqlExecutor().query(
    `UPDATE chatbot_workspaces AS w
     SET name = $3
     WHERE w.id = $1
       AND EXISTS (
         SELECT 1 FROM chatbot_workspace_members AS viewer
         WHERE viewer.workspace_id = w.id
           AND viewer.user_id = $2
           AND viewer.role IN ('owner', 'admin')
       )
     RETURNING w.id, w.name, w.slug`,
    [workspaceId, userId, name],
  )) as SettingsSnapshot["workspace"][];
  return rows[0] ?? null;
}

export async function updateProfileName(
  workspaceId: string,
  userId: string,
  name: string,
): Promise<SettingsSnapshot["profile"] | null> {
  const rows = (await getSqlExecutor().query(
    `UPDATE chatbot_users AS u
     SET name = $3
     WHERE u.id = $2
       AND EXISTS (
         SELECT 1 FROM chatbot_workspace_members AS viewer
         WHERE viewer.workspace_id = $1
           AND viewer.user_id = u.id
       )
     RETURNING u.id, u.name, u.email`,
    [workspaceId, userId, name],
  )) as SettingsSnapshot["profile"][];
  return rows[0] ?? null;
}
