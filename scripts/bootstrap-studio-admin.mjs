import { createHash, randomBytes, randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const confirmation = "--confirm-first-studio-admin";
if (!process.argv.includes(confirmation)) {
  console.error(`Refusing to bootstrap an administrator without ${confirmation}.`);
  process.exit(1);
}

const databaseUrl = process.env.CHATBOT_MIGRATION_DATABASE_URL?.trim();
const email = process.env.STUDIO_BOOTSTRAP_EMAIL?.trim().toLowerCase();
const displayName = process.env.STUDIO_BOOTSTRAP_DISPLAY_NAME?.trim();
const environment = process.env.CHATBOT_DATABASE_ENVIRONMENT?.trim();
const missing = [
  ["CHATBOT_MIGRATION_DATABASE_URL", databaseUrl],
  ["STUDIO_BOOTSTRAP_EMAIL", email],
  ["STUDIO_BOOTSTRAP_DISPLAY_NAME", displayName],
  ["CHATBOT_DATABASE_ENVIRONMENT", environment],
].filter(([, value]) => !value).map(([key]) => key);
if (missing.length) {
  console.error(`Missing Studio bootstrap keys: ${missing.join(", ")}`);
  process.exit(1);
}
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) throw new Error("Bootstrap email is invalid.");
if (displayName.length < 2 || displayName.length > 120) throw new Error("Bootstrap display name is invalid.");
if (!["development", "staging", "production"].includes(environment)) throw new Error("Database environment is invalid.");

const sql = neon(databaseUrl);
const identityRows = await sql.query(`SELECT platform_id, database_purpose, environment, schema_version
  FROM chatbot_platform_identity WHERE singleton = TRUE`);
const identity = identityRows[0];
if (!identity || identity.platform_id !== "aureum-chatbot-central" || identity.database_purpose !== "chatbot") {
  throw new Error("This is not an Aureum Chatbot Database.");
}
if (identity.environment !== environment || Number(identity.schema_version) < 7) {
  throw new Error("Chatbot Database environment or schema is not ready for Studio bootstrap.");
}
const principalCountRows = await sql.query(`SELECT COUNT(*) AS count FROM chatbot_admin_principals`);
if (Number(principalCountRows[0]?.count ?? 0) !== 0) {
  throw new Error("Studio already has an administrator; use the approved identity-management process.");
}

const principalId = randomUUID();
const keyId = randomUUID();
const requestId = randomUUID();
const auditId = randomUUID();
const rawKey = `aureum_admin_${randomBytes(32).toString("base64url")}`;
const keyHash = createHash("sha256").update(rawKey, "utf8").digest("hex");
const createdAt = new Date();
const expiresAt = new Date(createdAt.getTime() + 30 * 24 * 60 * 60_000);

const rows = await sql.query(
  `WITH principal AS (
     INSERT INTO chatbot_admin_principals
       (id, email, display_name, role, status, created_at, updated_at)
     VALUES ($1::uuid, $2, $3, 'super_admin', 'active', $4::timestamptz, $4::timestamptz)
     RETURNING id
   ), api_key AS (
     INSERT INTO chatbot_admin_api_keys
       (id, principal_id, key_hash, label, expires_at, created_at)
     SELECT $5::uuid, id, $6, 'initial-bootstrap', $7::timestamptz, $4::timestamptz FROM principal
   ), audited AS (
     INSERT INTO chatbot_studio_audit_log
       (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
     SELECT $8::uuid, $9::uuid, id, 'principal.bootstrapped', 'admin_principal', id, 'succeeded',
            jsonb_build_object('role', 'super_admin', 'keyExpiry', $7::timestamptz), $4::timestamptz
     FROM principal
   )
   SELECT id FROM principal`,
  [principalId, email, displayName, createdAt.toISOString(), keyId, keyHash, expiresAt.toISOString(), auditId, requestId],
);
if (rows.length !== 1) throw new Error("Studio administrator bootstrap failed.");

console.log(JSON.stringify({
  created: true,
  principalId,
  role: "super_admin",
  expiresAt: expiresAt.toISOString(),
  apiKey: rawKey,
  warning: "This key is displayed once. Store it in the approved secret manager and clear the terminal history.",
}, null, 2));
