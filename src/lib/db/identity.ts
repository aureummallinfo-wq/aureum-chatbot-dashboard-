import { z } from "zod";
import type { SqlExecutor } from "@/lib/db/neon";

export const CHATBOT_DATABASE_PLATFORM_ID = "aureum-chatbot-central" as const;
export const CHATBOT_DATABASE_PURPOSE = "chatbot" as const;
export const CHATBOT_DATABASE_SCHEMA_VERSION = 12 as const;

export const DatabaseEnvironmentSchema = z.enum(["development", "staging", "production"]);
export type DatabaseEnvironment = z.infer<typeof DatabaseEnvironmentSchema>;

const IdentifierSchema = z.string().trim().regex(/^[a-z][a-z0-9_-]{2,62}$/);
const RoleSchema = z.string().trim().regex(/^[a-z_][a-z0-9_]{2,62}$/);

export const ExpectedDatabaseBoundarySchema = z.object({
  databaseUrl: z.string().trim().min(1),
  databaseName: IdentifierSchema,
  databaseInstanceId: z.uuid(),
  environment: DatabaseEnvironmentSchema,
  runtimeRole: RoleSchema,
});

export type ExpectedDatabaseBoundary = z.infer<typeof ExpectedDatabaseBoundarySchema>;

export const DatabaseIdentitySchema = z.object({
  platformId: z.literal(CHATBOT_DATABASE_PLATFORM_ID),
  databaseInstanceId: z.uuid(),
  databasePurpose: z.literal(CHATBOT_DATABASE_PURPOSE),
  environment: DatabaseEnvironmentSchema,
  schemaVersion: z.number().int().min(CHATBOT_DATABASE_SCHEMA_VERSION),
  databaseName: IdentifierSchema,
  connectedDatabase: IdentifierSchema,
  connectedRole: RoleSchema,
});

export type DatabaseIdentity = z.infer<typeof DatabaseIdentitySchema>;

export class DatabaseBoundaryError extends Error {
  constructor(readonly code: string) {
    super("The configured database does not satisfy the chatbot data boundary.");
    this.name = "DatabaseBoundaryError";
  }
}

export const DATABASE_IDENTITY_QUERY = `SELECT
  platform_id,
  database_instance_id,
  database_purpose,
  environment,
  schema_version,
  database_name,
  current_database() AS connected_database,
  current_user AS connected_role
FROM chatbot_platform_identity
WHERE singleton = TRUE`;

export function databaseNameFromUrl(value: string) {
  try {
    const url = new URL(value);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.username) {
      throw new Error("invalid_database_url");
    }
    const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
    if (!databaseName || databaseName.includes("/")) throw new Error("database_name_missing");
    return databaseName;
  } catch {
    throw new DatabaseBoundaryError("database_url_invalid");
  }
}

export function expectedDatabaseBoundaryFromEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  const expected = ExpectedDatabaseBoundarySchema.safeParse({
    databaseUrl: environment.CHATBOT_DATABASE_URL,
    databaseName: environment.CHATBOT_DATABASE_NAME,
    databaseInstanceId: environment.CHATBOT_DATABASE_INSTANCE_ID,
    environment: environment.CHATBOT_DATABASE_ENVIRONMENT,
    runtimeRole: environment.CHATBOT_DATABASE_RUNTIME_ROLE,
  });
  if (!expected.success) throw new DatabaseBoundaryError("database_boundary_configuration_invalid");
  if (databaseNameFromUrl(expected.data.databaseUrl) !== expected.data.databaseName) {
    throw new DatabaseBoundaryError("database_url_name_mismatch");
  }
  return expected.data;
}

function identityFromRow(row: unknown) {
  const parsed = z.object({
    platform_id: z.string(),
    database_instance_id: z.string(),
    database_purpose: z.string(),
    environment: z.string(),
    schema_version: z.union([z.number(), z.string().regex(/^\d+$/)]).transform(Number),
    database_name: z.string(),
    connected_database: z.string(),
    connected_role: z.string(),
  }).safeParse(row);
  if (!parsed.success) throw new DatabaseBoundaryError("database_identity_invalid");
  const identity = DatabaseIdentitySchema.safeParse({
    platformId: parsed.data.platform_id,
    databaseInstanceId: parsed.data.database_instance_id,
    databasePurpose: parsed.data.database_purpose,
    environment: parsed.data.environment,
    schemaVersion: parsed.data.schema_version,
    databaseName: parsed.data.database_name,
    connectedDatabase: parsed.data.connected_database,
    connectedRole: parsed.data.connected_role,
  });
  if (!identity.success) throw new DatabaseBoundaryError("database_identity_invalid");
  return identity.data;
}

export async function verifyDatabaseBoundary(
  sql: SqlExecutor,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const expected = expectedDatabaseBoundaryFromEnvironment(environment);
  let rows: unknown[];
  try {
    rows = await sql.query(DATABASE_IDENTITY_QUERY);
  } catch (error) {
    if (error instanceof DatabaseBoundaryError) throw error;
    throw new DatabaseBoundaryError("database_identity_unavailable");
  }
  if (rows.length !== 1) throw new DatabaseBoundaryError("database_identity_missing");
  const identity = identityFromRow(rows[0]);

  if (identity.databaseInstanceId !== expected.databaseInstanceId) {
    throw new DatabaseBoundaryError("database_instance_mismatch");
  }
  if (identity.environment !== expected.environment) {
    throw new DatabaseBoundaryError("database_environment_mismatch");
  }
  if (identity.databaseName !== expected.databaseName || identity.connectedDatabase !== expected.databaseName) {
    throw new DatabaseBoundaryError("database_name_mismatch");
  }
  if (identity.connectedRole !== expected.runtimeRole) {
    throw new DatabaseBoundaryError("database_runtime_role_mismatch");
  }
  return identity;
}

