import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { getSqlExecutor } from "@/lib/db/neon";

export type WorkspaceTokenScope = "analytics:read";
export type TokenSummary = {
  id: string;
  name: string;
  prefix: string;
  scope: WorkspaceTokenScope;
  createdByName: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  rotatedFromId: string | null;
  creatorHasAccess: boolean;
};
export type TokenIssue = { token: TokenSummary; secret: string };
export type TokenMutation<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "forbidden" | "not_found" | "conflict" };

type TokenRow = {
  id: string;
  name: string;
  token_prefix: string;
  scope: WorkspaceTokenScope;
  created_by_name: string;
  created_at: string | Date;
  expires_at: string | Date;
  last_used_at: string | Date | null;
  revoked_at: string | Date | null;
  rotated_from_id: string | null;
  creator_has_access: boolean;
};
type MutationRow = { authorized: boolean; existing?: boolean; token: TokenRow | null };
type ListRow = { role: "owner" | "admin" | null; tokens: TokenRow[] };

const TOKEN_PATTERN = /^aur_live_[A-Za-z0-9_-]{43}$/;
const ACTIVE_LIMIT = 100;
function timestamp(value: string | Date | null) {
  return value === null ? null : new Date(value).toISOString();
}
function summary(row: TokenRow): TokenSummary {
  return {
    id: row.id,
    name: row.name,
    prefix: row.token_prefix,
    scope: row.scope,
    createdByName: row.created_by_name,
    createdAt: timestamp(row.created_at)!,
    expiresAt: timestamp(row.expires_at)!,
    lastUsedAt: timestamp(row.last_used_at),
    revokedAt: timestamp(row.revoked_at),
    rotatedFromId: row.rotated_from_id,
    creatorHasAccess: row.creator_has_access,
  };
}
function secret() {
  return "aur_live_" + randomBytes(32).toString("base64url");
}
function digest(rawToken: string) {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}
function mutation<T>(row: MutationRow | undefined, format: (token: TokenRow) => T): TokenMutation<T> {
  if (!row?.authorized) return { ok: false, reason: "forbidden" };
  if (!row.token) return { ok: false, reason: row.existing === false ? "not_found" : "conflict" };
  return { ok: true, value: format(row.token) };
}

/** Every successful validation reads expiry/revocation and updates last-used in one statement. */
export async function validateWorkspaceApiToken(
  rawToken: string,
  scope: WorkspaceTokenScope,
): Promise<{ workspaceId: string; tokenId: string } | null> {
  if (!TOKEN_PATTERN.test(rawToken) || scope !== "analytics:read") return null;
  const rows = await getSqlExecutor().query(
    [
      "UPDATE chatbot_workspace_tokens AS token",
      "SET last_used_at = clock_timestamp()",
      "WHERE token.token_hash = $1 AND token.scope = $2",
      "AND token.revoked_at IS NULL AND token.expires_at > clock_timestamp()",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members creator_access",
      "WHERE creator_access.workspace_id = token.workspace_id",
      "AND creator_access.user_id = token.created_by",
      "AND creator_access.role IN ('owner', 'admin')",
      "AND creator_access.token_epoch = token.creator_epoch)",
      "RETURNING token.id AS token_id, token.workspace_id",
    ].join(" "),
    [digest(rawToken), scope],
  ) as Array<{ token_id: string; workspace_id: string }>;
  return rows[0] ? { workspaceId: rows[0].workspace_id, tokenId: rows[0].token_id } : null;
}

/** A missing membership and a member role both fail closed; no token data is returned. */
export async function listWorkspaceApiTokens(workspaceId: string, userId: string) {
  const rows = await getSqlExecutor().query(
    [
      "WITH access AS MATERIALIZED (",
      "SELECT role FROM chatbot_workspace_members",
      "WHERE workspace_id = $1 AND user_id = $2 AND role IN ('owner', 'admin')",
      "), items AS (",
      "SELECT token.id, token.name, token.token_prefix, token.scope,",
      "creator.name AS created_by_name, token.created_at, token.expires_at,",
      "EXISTS (SELECT 1 FROM chatbot_workspace_members creator_access",
      "WHERE creator_access.workspace_id = token.workspace_id",
      "AND creator_access.user_id = token.created_by",
      "AND creator_access.role IN ('owner', 'admin')",
      "AND creator_access.token_epoch = token.creator_epoch) AS creator_has_access,",
      "token.last_used_at, token.revoked_at, token.rotated_from_id",
      "FROM chatbot_workspace_tokens token",
      "JOIN chatbot_users creator ON creator.id = token.created_by",
      "WHERE token.workspace_id = $1 AND EXISTS (SELECT 1 FROM access)",
      "ORDER BY token.created_at DESC, token.id DESC LIMIT 250",
      ") SELECT (SELECT role FROM access) AS role,",
      "COALESCE((SELECT jsonb_agg(to_jsonb(items) ORDER BY created_at DESC, id DESC) FROM items), '[]'::jsonb) AS tokens",
    ].join(" "),
    [workspaceId, userId],
  ) as ListRow[];
  if (!rows[0]?.role) return null;
  return { tokens: rows[0].tokens.map(summary), canManage: true };
}

export async function createWorkspaceApiToken(
  workspaceId: string,
  userId: string,
  input: { name: string; scope: WorkspaceTokenScope; expiresAt: string },
): Promise<TokenMutation<TokenIssue>> {
  const rawToken = secret();
  const rows = await getSqlExecutor().query(
    [
      "WITH access AS MATERIALIZED (",
      "SELECT creator.name AS actor_name, m.token_epoch AS creator_epoch FROM chatbot_workspace_members m",
      "JOIN chatbot_users creator ON creator.id = m.user_id",
      "WHERE m.workspace_id = $1 AND m.user_id = $2 AND m.role IN ('owner', 'admin')",
      "), issued AS (",
      "INSERT INTO chatbot_workspace_tokens",
      "(workspace_id, created_by, creator_epoch, name, scope, expires_at, token_hash, token_prefix)",
      "SELECT $1, $2, access.creator_epoch, $3, $4, $5::timestamptz, $6, $7 FROM access",
      "WHERE (SELECT count(*) FROM chatbot_workspace_tokens",
      "WHERE workspace_id = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()) < $8",
      "RETURNING id, workspace_id, name, token_prefix, scope, created_at, expires_at,",
      "last_used_at, revoked_at, rotated_from_id",
      "), audited AS (",
      "INSERT INTO chatbot_workspace_activity",
      "(workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT issued.workspace_id, $2, 'api_key.created', 'workspace_token', issued.id, '{}'::jsonb",
      "FROM issued RETURNING id",
      ") SELECT EXISTS(SELECT 1 FROM access) AS authorized,",
      "(SELECT to_jsonb(issued) || jsonb_build_object('created_by_name', access.actor_name, 'creator_has_access', true)",
      "FROM issued CROSS JOIN access CROSS JOIN audited) AS token",
    ].join(" "),
    [workspaceId, userId, input.name, input.scope, input.expiresAt, digest(rawToken), rawToken.slice(0, 17), ACTIVE_LIMIT],
  ) as MutationRow[];
  return mutation(rows[0], (row) => ({ token: summary(row), secret: rawToken }));
}

/** Safe cutover: issue a linked replacement; the original stays active until explicit revocation. */
export async function rotateWorkspaceApiToken(
  workspaceId: string,
  userId: string,
  sourceId: string,
  expiresAt: string,
): Promise<TokenMutation<TokenIssue>> {
  const rawToken = secret();
  const rows = await getSqlExecutor().query(
    [
      "WITH access AS MATERIALIZED (",
      "SELECT creator.name AS actor_name, m.token_epoch AS creator_epoch FROM chatbot_workspace_members m",
      "JOIN chatbot_users creator ON creator.id = m.user_id",
      "WHERE m.workspace_id = $1 AND m.user_id = $2 AND m.role IN ('owner', 'admin')",
      "), source AS MATERIALIZED (",
      "SELECT old.id, old.name, old.scope FROM chatbot_workspace_tokens old",
      "WHERE old.workspace_id = $1 AND old.id = $3 AND old.revoked_at IS NULL",
      "AND EXISTS (SELECT 1 FROM access) FOR UPDATE OF old",
      "), issued AS (",
      "INSERT INTO chatbot_workspace_tokens",
      "(workspace_id, created_by, creator_epoch, name, scope, expires_at, token_hash, token_prefix, rotated_from_id)",
      "SELECT $1, $2, access.creator_epoch, source.name, source.scope, $4::timestamptz, $5, $6, source.id",
      "FROM source CROSS JOIN access",
      "WHERE (SELECT count(*) FROM chatbot_workspace_tokens",
      "WHERE workspace_id = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()) < $7",
      "RETURNING id, workspace_id, name, token_prefix, scope, created_at, expires_at,",
      "last_used_at, revoked_at, rotated_from_id",
      "), audited AS (",
      "INSERT INTO chatbot_workspace_activity",
      "(workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT issued.workspace_id, $2, 'api_key.rotated', 'workspace_token', issued.id, '{}'::jsonb",
      "FROM issued RETURNING id",
      ") SELECT EXISTS(SELECT 1 FROM access) AS authorized,",
      "EXISTS(SELECT 1 FROM chatbot_workspace_tokens WHERE workspace_id = $1 AND id = $3) AS existing,",
      "(SELECT to_jsonb(issued) || jsonb_build_object('created_by_name', access.actor_name, 'creator_has_access', true)",
      "FROM issued CROSS JOIN access CROSS JOIN audited) AS token",
    ].join(" "),
    [workspaceId, userId, sourceId, expiresAt, digest(rawToken), rawToken.slice(0, 17), ACTIVE_LIMIT],
  ) as MutationRow[];
  return mutation(rows[0], (row) => ({ token: summary(row), secret: rawToken }));
}

export async function revokeWorkspaceApiToken(
  workspaceId: string,
  userId: string,
  tokenId: string,
): Promise<TokenMutation<TokenSummary>> {
  const rows = await getSqlExecutor().query(
    [
      "WITH access AS MATERIALIZED (",
      "SELECT 1 FROM chatbot_workspace_members",
      "WHERE workspace_id = $1 AND user_id = $2 AND role IN ('owner', 'admin')",
      "), revoked AS (",
      "UPDATE chatbot_workspace_tokens token SET revoked_at = clock_timestamp()",
      "WHERE token.workspace_id = $1 AND token.id = $3 AND token.revoked_at IS NULL",
      "AND EXISTS (SELECT 1 FROM access)",
      "RETURNING token.id, token.workspace_id, token.name, token.token_prefix, token.scope,",
      "token.created_by, token.creator_epoch, token.created_at, token.expires_at, token.last_used_at,",
      "token.revoked_at, token.rotated_from_id",
      "), audited AS (",
      "INSERT INTO chatbot_workspace_activity",
      "(workspace_id, actor_user_id, action, resource_type, resource_id, details)",
      "SELECT revoked.workspace_id, $2, 'api_key.revoked', 'workspace_token', revoked.id, '{}'::jsonb",
      "FROM revoked RETURNING id",
      ") SELECT EXISTS(SELECT 1 FROM access) AS authorized,",
      "EXISTS(SELECT 1 FROM chatbot_workspace_tokens WHERE workspace_id = $1 AND id = $3) AS existing,",
      "(SELECT to_jsonb(revoked) || jsonb_build_object('created_by_name', creator.name,",
      "'creator_has_access', EXISTS (SELECT 1 FROM chatbot_workspace_members creator_access",
      "WHERE creator_access.workspace_id = revoked.workspace_id",
      "AND creator_access.user_id = revoked.created_by",
      "AND creator_access.role IN ('owner', 'admin')",
      "AND creator_access.token_epoch = revoked.creator_epoch))",
      "FROM revoked JOIN chatbot_users creator ON creator.id = revoked.created_by CROSS JOIN audited) AS token",
    ].join(" "),
    [workspaceId, userId, tokenId],
  ) as MutationRow[];
  return mutation(rows[0], summary);
}
