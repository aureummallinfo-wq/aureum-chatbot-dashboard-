import { neon } from "@neondatabase/serverless";

const requiredKeys = [
  "CHATBOT_DATABASE_URL",
  "CHATBOT_DATABASE_NAME",
  "CHATBOT_DATABASE_INSTANCE_ID",
  "CHATBOT_DATABASE_ENVIRONMENT",
  "CHATBOT_DATABASE_RUNTIME_ROLE",
];
const missing = requiredKeys.filter((key) => !process.env[key]?.trim());
if (missing.length) {
  console.error(`Missing database verification keys: ${missing.join(", ")}`);
  process.exit(1);
}
if (process.env.CRM_DATABASE_URL?.trim()) {
  console.error("CRM_DATABASE_URL must not be configured in the chatbot runtime.");
  process.exit(1);
}

const databaseUrl = process.env.CHATBOT_DATABASE_URL.trim();
const databaseName = process.env.CHATBOT_DATABASE_NAME.trim();
const instanceId = process.env.CHATBOT_DATABASE_INSTANCE_ID.trim();
const environment = process.env.CHATBOT_DATABASE_ENVIRONMENT.trim();
const runtimeRole = process.env.CHATBOT_DATABASE_RUNTIME_ROLE.trim();
const parsedUrl = new URL(databaseUrl);
if (!["postgres:", "postgresql:"].includes(parsedUrl.protocol)) throw new Error("Database URL must use PostgreSQL.");
if (decodeURIComponent(parsedUrl.pathname.replace(/^\//, "")) !== databaseName) {
  throw new Error("Database URL/name mismatch.");
}

const sql = neon(databaseUrl);
const rows = await sql.query(`SELECT
  platform_id,
  database_instance_id,
  database_purpose,
  environment,
  schema_version,
  database_name,
  current_database() AS connected_database,
  current_user AS connected_role,
  to_regclass('public.chatbot_conversations') IS NOT NULL AS conversations,
  to_regclass('public.chatbot_messages') IS NOT NULL AS messages,
  to_regclass('public.chatbot_turns') IS NOT NULL AS turns,
  to_regclass('public.chatbot_crm_outbox') IS NOT NULL AS crm_outbox,
  to_regclass('public.chatbot_crm_delivery_attempts') IS NOT NULL AS crm_delivery_attempts,
  to_regclass('public.chatbot_operational_events') IS NOT NULL AS operational_events,
  to_regclass('public.chatbot_incidents') IS NOT NULL AS incidents,
  to_regclass('public.chatbot_incident_events') IS NOT NULL AS incident_events,
  to_regclass('public.chatbot_admin_principals') IS NOT NULL AS admin_principals,
  to_regclass('public.chatbot_admin_api_keys') IS NOT NULL AS admin_api_keys,
  to_regclass('public.chatbot_studio_documents') IS NOT NULL AS studio_documents,
  to_regclass('public.chatbot_studio_document_revisions') IS NOT NULL AS studio_document_revisions,
  to_regclass('public.chatbot_studio_releases') IS NOT NULL AS studio_releases,
  to_regclass('public.chatbot_studio_release_approvals') IS NOT NULL AS studio_release_approvals,
  to_regclass('public.chatbot_studio_integrations') IS NOT NULL AS studio_integrations,
  to_regclass('public.chatbot_studio_audit_log') IS NOT NULL AS studio_audit_log,
  to_regclass('public.chatbot_agents') IS NOT NULL AS agents,
  to_regclass('public.chatbot_agent_versions') IS NOT NULL AS agent_versions,
  to_regclass('public.chatbot_agent_version_approvals') IS NOT NULL AS agent_version_approvals,
  to_regclass('public.chatbot_agent_deployments') IS NOT NULL AS agent_deployments,
  to_regclass('public.chatbot_agent_deployment_history') IS NOT NULL AS agent_deployment_history,
  to_regclass('public.chatbot_flows') IS NOT NULL AS flows,
  to_regclass('public.chatbot_flow_versions') IS NOT NULL AS flow_versions,
  to_regclass('public.chatbot_flow_version_approvals') IS NOT NULL AS flow_version_approvals
FROM chatbot_platform_identity
WHERE singleton = TRUE`);
if (rows.length !== 1) throw new Error("Database identity is missing.");
const result = rows[0];
const tableKeys = [
  "conversations", "messages", "turns", "crm_outbox", "crm_delivery_attempts", "operational_events",
  "incidents", "incident_events", "admin_principals", "admin_api_keys", "studio_documents",
  "studio_document_revisions", "studio_releases", "studio_release_approvals", "studio_integrations", "studio_audit_log",
  "agents", "agent_versions", "agent_version_approvals", "agent_deployments", "agent_deployment_history",
  "flows", "flow_versions", "flow_version_approvals",
];
const mismatches = [];
if (result.platform_id !== "aureum-chatbot-central") mismatches.push("platform_id");
if (result.database_purpose !== "chatbot") mismatches.push("database_purpose");
if (result.database_instance_id !== instanceId) mismatches.push("database_instance_id");
if (result.environment !== environment) mismatches.push("environment");
if (result.database_name !== databaseName || result.connected_database !== databaseName) mismatches.push("database_name");
if (result.connected_role !== runtimeRole) mismatches.push("runtime_role");
if (Number(result.schema_version) < 7) mismatches.push("schema_version");
for (const key of tableKeys) if (result[key] !== true) mismatches.push(`table:${key}`);

console.log(JSON.stringify({
  verified: mismatches.length === 0,
  platformId: result.platform_id,
  databaseName,
  databaseInstanceId: result.database_instance_id,
  environment: result.environment,
  schemaVersion: Number(result.schema_version),
  runtimeRole: result.connected_role,
  requiredTables: tableKeys.length,
  missingOrMismatched: mismatches,
}, null, 2));
if (mismatches.length) process.exitCode = 1;
