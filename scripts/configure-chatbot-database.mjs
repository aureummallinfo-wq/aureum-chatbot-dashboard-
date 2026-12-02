import { neon } from "@neondatabase/serverless";

const confirmation = "--confirm-dedicated-chatbot-database";
if (!process.argv.includes(confirmation)) {
  console.error(`Refusing to configure database identity without ${confirmation}.`);
  process.exit(1);
}

const databaseUrl = process.env.CHATBOT_MIGRATION_DATABASE_URL?.trim();
const expectedName = process.env.CHATBOT_DATABASE_NAME?.trim();
const expectedEnvironment = process.env.CHATBOT_DATABASE_ENVIRONMENT?.trim();
const runtimeRole = process.env.CHATBOT_DATABASE_RUNTIME_ROLE?.trim();
const missing = [
  ["CHATBOT_MIGRATION_DATABASE_URL", databaseUrl],
  ["CHATBOT_DATABASE_NAME", expectedName],
  ["CHATBOT_DATABASE_ENVIRONMENT", expectedEnvironment],
  ["CHATBOT_DATABASE_RUNTIME_ROLE", runtimeRole],
].filter(([, value]) => !value).map(([key]) => key);
if (missing.length) {
  console.error(`Missing database configuration keys: ${missing.join(", ")}`);
  process.exit(1);
}
if (!["development", "staging", "production"].includes(expectedEnvironment)) {
  console.error("CHATBOT_DATABASE_ENVIRONMENT must be development, staging, or production.");
  process.exit(1);
}
if (!/^[a-z][a-z0-9_-]{2,62}$/.test(expectedName)) {
  console.error("CHATBOT_DATABASE_NAME is invalid.");
  process.exit(1);
}
if (!/^[a-z_][a-z0-9_]{2,62}$/.test(runtimeRole)) {
  console.error("CHATBOT_DATABASE_RUNTIME_ROLE is invalid.");
  process.exit(1);
}

const parsedUrl = new URL(databaseUrl);
const connectedName = decodeURIComponent(parsedUrl.pathname.replace(/^\//, ""));
if (!["postgres:", "postgresql:"].includes(parsedUrl.protocol) || connectedName !== expectedName) {
  console.error("CHATBOT_MIGRATION_DATABASE_URL does not identify CHATBOT_DATABASE_NAME.");
  process.exit(1);
}

const sql = neon(databaseUrl);
const rows = await sql.query(`SELECT
  platform_id,
  database_instance_id,
  database_purpose,
  environment,
  schema_version,
  database_name,
  current_database() AS connected_database
FROM chatbot_platform_identity
WHERE singleton = TRUE`);
if (rows.length !== 1) throw new Error("Chatbot database identity is missing.");
const identity = rows[0];
if (identity.platform_id !== "aureum-chatbot-central" || identity.database_purpose !== "chatbot") {
  throw new Error("This is not an Aureum Chatbot Database.");
}
if (identity.database_name !== expectedName || identity.connected_database !== expectedName) {
  throw new Error("Database name boundary mismatch.");
}
if (!Number.isInteger(Number(identity.schema_version)) || Number(identity.schema_version) < 8) {
  throw new Error("Database schema version 8 is required.");
}
if (!['unconfigured', expectedEnvironment].includes(identity.environment)) {
  throw new Error("Database is already bound to a different environment.");
}

if (identity.environment === "unconfigured") {
  await sql.query(
    `UPDATE chatbot_platform_identity
     SET environment = $1, updated_at = NOW()
     WHERE singleton = TRUE AND environment = 'unconfigured'`,
    [expectedEnvironment],
  );
}

console.log(JSON.stringify({
  configured: true,
  platformId: "aureum-chatbot-central",
  databaseName: expectedName,
  databaseInstanceId: identity.database_instance_id,
  environment: expectedEnvironment,
  schemaVersion: Number(identity.schema_version),
  runtimeRoleRequired: runtimeRole,
  nextRequiredEnvironmentKey: "CHATBOT_DATABASE_INSTANCE_ID",
}, null, 2));
