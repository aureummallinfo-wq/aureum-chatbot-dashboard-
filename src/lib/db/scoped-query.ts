import "server-only";
import { getSqlExecutor, type SqlExecutor } from "./neon";

export type ScopedExecutor = {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<unknown[]>;
  workspaceId: string;
};

export function createScopedExecutor(workspaceId: string): ScopedExecutor {
  const db: SqlExecutor = getSqlExecutor();
  return {
    workspaceId,
    async query(sql: string, params: unknown[] = []) {
      return db.query(sql, params);
    },
  };
}

export async function scopedQuery<T = unknown>(
  workspaceId: string,
  table: string,
  conditions?: string,
  params?: unknown[],
): Promise<T[]> {
  const db = getSqlExecutor();
  const baseParams = [workspaceId];
  const whereClause = conditions
    ? `workspace_id = $1 AND (${conditions})`
    : "workspace_id = $1";
  const allParams = conditions && params
    ? [...baseParams, ...params]
    : baseParams;
  return db.query(
    `SELECT * FROM ${table} WHERE ${whereClause}`,
    allParams,
  ) as Promise<T[]>;
}

export async function scopedInsert<T = unknown>(
  workspaceId: string,
  table: string,
  columns: string[],
  values: unknown[],
  returning = "*",
): Promise<T[]> {
  const db = getSqlExecutor();
  const allColumns = ["workspace_id", ...columns];
  const allValues = [workspaceId, ...values];
  const placeholders = allValues.map((_, i) => `$${i + 1}`).join(", ");
  return db.query(
    `INSERT INTO ${table} (${allColumns.join(", ")}) VALUES (${placeholders}) RETURNING ${returning}`,
    allValues,
  ) as Promise<T[]>;
}
