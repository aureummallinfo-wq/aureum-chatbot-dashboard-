import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: string;
  workspace_id: string | null;
  created_at: string;
};

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  created_at: string;
};

export type WorkspaceMember = {
  user_id: string;
  workspace_id: string;
  role: "owner" | "admin" | "member";
  created_at: string;
};

export async function ensureAuthTables() {
  // Auth tables are created by migration 0008. This function is kept as a
  // no-op so existing callers (register/login routes) don't break. The
  // runtime role does not have CREATE TABLE permission.
}

export async function findUserByEmail(
  email: string,
): Promise<AuthUser | undefined> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT id, name, email, password_hash, role, workspace_id, created_at FROM chatbot_users WHERE email = $1 LIMIT 1",
    [email],
  )) as AuthUser[];
  return rows[0];
}

export async function createUser(
  name: string,
  email: string,
  passwordHash: string,
  workspaceId?: string,
): Promise<AuthUser> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "INSERT INTO chatbot_users (name, email, password_hash, workspace_id) VALUES ($1, $2, $3, $4) RETURNING id, name, email, password_hash, role, workspace_id, created_at",
    [name, email, passwordHash, workspaceId ?? null],
  )) as AuthUser[];
  return rows[0];
}

export async function getUserCount(): Promise<number> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT COUNT(*)::int AS count FROM chatbot_users",
  )) as { count: number }[];
  return rows[0]?.count ?? 0;
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export async function createWorkspace(name: string): Promise<Workspace> {
  const db = getSqlExecutor();
  const baseSlug = generateSlug(name);
  const slug = `${baseSlug}-${Date.now().toString(36)}`;
  const rows = (await db.query(
    "INSERT INTO chatbot_workspaces (name, slug) VALUES ($1, $2) RETURNING id, name, slug, created_at",
    [name, slug],
  )) as Workspace[];
  return rows[0];
}

export async function addWorkspaceMember(
  userId: string,
  workspaceId: string,
  role: WorkspaceMember["role"],
): Promise<void> {
  const db = getSqlExecutor();
  await db.query(
    "INSERT INTO chatbot_workspace_members (user_id, workspace_id, role) VALUES ($1, $2, $3) ON CONFLICT (user_id, workspace_id) DO NOTHING",
    [userId, workspaceId, role],
  );
}

export async function setUserWorkspace(
  userId: string,
  workspaceId: string,
): Promise<void> {
  const db = getSqlExecutor();
  await db.query(
    "UPDATE chatbot_users SET workspace_id = $1 WHERE id = $2",
    [workspaceId, userId],
  );
}

export async function getWorkspaceById(
  workspaceId: string,
): Promise<Workspace | undefined> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT id, name, slug, created_at FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
    [workspaceId],
  )) as Workspace[];
  return rows[0];
}

export async function getUserWorkspaceId(userId: string): Promise<string | undefined> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT workspace_id FROM chatbot_workspace_members WHERE user_id = $1 LIMIT 1",
    [userId],
  )) as { workspace_id: string }[];
  return rows[0]?.workspace_id;
}
