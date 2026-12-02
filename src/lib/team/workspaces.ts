import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";

export type UserWorkspace = {
  id: string;
  name: string;
  slug: string;
  role: "owner" | "admin" | "member";
};

export async function listUserWorkspaces(userId: string): Promise<UserWorkspace[]> {
  const db = getSqlExecutor();
  return (await db.query(
    `SELECT w.id, w.name, w.slug, m.role
     FROM chatbot_workspace_members AS m
     JOIN chatbot_workspaces AS w ON w.id = m.workspace_id
     WHERE m.user_id = $1
     ORDER BY lower(w.name), w.id`,
    [userId],
  )) as UserWorkspace[];
}

export async function switchUserWorkspace(
  userId: string,
  workspaceId: string,
): Promise<UserWorkspace | null> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    `WITH eligible AS (
       SELECT w.id, w.name, w.slug, m.role
       FROM chatbot_workspace_members AS m
       JOIN chatbot_workspaces AS w ON w.id = m.workspace_id
       WHERE m.user_id = $1 AND m.workspace_id = $2
     ), updated AS (
       UPDATE chatbot_users AS u
       SET workspace_id = $2
       FROM eligible AS e
       WHERE u.id = $1
       RETURNING e.id, e.name, e.slug, e.role
     )
     SELECT id, name, slug, role FROM updated`,
    [userId, workspaceId],
  )) as UserWorkspace[];
  return rows[0] ?? null;
}
