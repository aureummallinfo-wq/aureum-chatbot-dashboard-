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
    [
      "WITH changed AS (",
      "UPDATE chatbot_workspaces AS w SET name = $3",
      "WHERE w.id = $1 AND w.name IS DISTINCT FROM $3",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members AS viewer",
      " WHERE viewer.workspace_id = w.id AND viewer.user_id = $2 AND viewer.role IN ('owner', 'admin'))",
      "RETURNING w.id, w.name, w.slug",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT $1, $2, 'workspace.renamed', 'workspace', changed.id,",
      " jsonb_build_object('changedFields', jsonb_build_array('name')) FROM changed RETURNING id",
      ")",
      "SELECT changed.id, changed.name, changed.slug FROM changed JOIN logged ON true",
    ].join("\n"),
    [workspaceId, userId, name],
  )) as SettingsSnapshot["workspace"][];
  if (rows[0]) return rows[0];
  // An authorized save of the current value is successful but creates no activity event.
  const unchanged = (await getSqlExecutor().query(
    [
      "SELECT w.id, w.name, w.slug FROM chatbot_workspaces w",
      "JOIN chatbot_workspace_members viewer ON viewer.workspace_id = w.id",
      "WHERE w.id = $1 AND viewer.user_id = $2",
      "AND viewer.role IN ('owner', 'admin') AND w.name = $3 LIMIT 1",
    ].join("\n"),
    [workspaceId, userId, name],
  )) as SettingsSnapshot["workspace"][];
  return unchanged[0] ?? null;
}

export async function updateProfileName(
  workspaceId: string,
  userId: string,
  name: string,
): Promise<SettingsSnapshot["profile"] | null> {
  const rows = (await getSqlExecutor().query(
    [
      "WITH changed AS (",
      "UPDATE chatbot_users AS u SET name = $3",
      "WHERE u.id = $2 AND u.name IS DISTINCT FROM $3",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members AS viewer",
      " WHERE viewer.workspace_id = $1 AND viewer.user_id = u.id)",
      "RETURNING u.id, u.name, u.email",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT $1, $2, 'profile.updated', 'profile', changed.id,",
      " jsonb_build_object('changedFields', jsonb_build_array('name')) FROM changed RETURNING id",
      ")",
      "SELECT changed.id, changed.name, changed.email FROM changed JOIN logged ON true",
    ].join("\n"),
    [workspaceId, userId, name],
  )) as SettingsSnapshot["profile"][];
  if (rows[0]) return rows[0];
  const unchanged = (await getSqlExecutor().query(
    [
      "SELECT u.id, u.name, u.email FROM chatbot_users u",
      "JOIN chatbot_workspace_members viewer ON viewer.user_id = u.id",
      "WHERE viewer.workspace_id = $1 AND u.id = $2 AND u.name = $3 LIMIT 1",
    ].join("\n"),
    [workspaceId, userId, name],
  )) as SettingsSnapshot["profile"][];
  return unchanged[0] ?? null;
}
