import { neon } from "@neondatabase/serverless";
import {
  type DatabaseIdentity,
  verifyDatabaseBoundary,
} from "@/lib/db/identity";

export type SqlExecutor = {
  query(query: string, parameters?: unknown[]): Promise<unknown[]>;
};

export type BoundaryVerifiedSqlExecutor = SqlExecutor & {
  identity(): Promise<DatabaseIdentity>;
};

let executor: BoundaryVerifiedSqlExecutor | null = null;

export function createBoundaryVerifiedSqlExecutor(
  raw: SqlExecutor,
  environment: NodeJS.ProcessEnv = process.env,
): BoundaryVerifiedSqlExecutor {
  let identityPromise: Promise<DatabaseIdentity> | null = null;
  const identity = () => {
    if (!identityPromise) identityPromise = verifyDatabaseBoundary(raw, environment);
    return identityPromise;
  };
  return {
    identity,
    async query(query, parameters = []) {
      await identity();
      return raw.query(query, parameters);
    },
  };
}

export function getSqlExecutor(environment: NodeJS.ProcessEnv = process.env) {
  if (executor) return executor;
  const databaseUrl = environment.CHATBOT_DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("CHATBOT_DATABASE_URL is not configured.");

  const client = neon(databaseUrl);
  const raw: SqlExecutor = {
    query: async (query, parameters = []) => client.query(query, parameters),
  };
  executor = createBoundaryVerifiedSqlExecutor(raw, environment);
  return executor;
}
