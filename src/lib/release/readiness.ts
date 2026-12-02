import type { SqlExecutor } from "@/lib/db/neon";
import { DatabaseBoundaryError, verifyDatabaseBoundary, type DatabaseIdentity } from "@/lib/db/identity";
import { buildPlatformTopology, PlatformTopologyError } from "@/lib/platform/topology";
import { validateStagingEnvironment } from "@/lib/release/environment";
import { RELEASE_CANDIDATE } from "@/lib/release/manifest";

export const RELEASE_READINESS_VERSION = "aureum-release-readiness-2026-12-02.v5" as const;

const REQUIRED_SCHEMA_QUERY = `SELECT
  to_regclass('public.chatbot_conversations') IS NOT NULL AS conversations,
  to_regclass('public.chatbot_messages') IS NOT NULL AS messages,
  to_regclass('public.chatbot_turns') IS NOT NULL AS turns,
  to_regclass('public.chatbot_crm_outbox') IS NOT NULL AS crm_outbox,
  to_regclass('public.chatbot_crm_delivery_attempts') IS NOT NULL AS crm_delivery_attempts,
  to_regclass('public.chatbot_operational_events') IS NOT NULL AS operational_events,
  to_regclass('public.chatbot_incidents') IS NOT NULL AS incidents,
  to_regclass('public.chatbot_incident_events') IS NOT NULL AS incident_events,
  to_regclass('public.chatbot_platform_identity') IS NOT NULL AS platform_identity,
  to_regclass('public.chatbot_admin_principals') IS NOT NULL AS admin_principals,
  to_regclass('public.chatbot_admin_api_keys') IS NOT NULL AS admin_api_keys,
  to_regclass('public.chatbot_studio_documents') IS NOT NULL AS studio_documents,
  to_regclass('public.chatbot_studio_document_revisions') IS NOT NULL AS studio_document_revisions,
  to_regclass('public.chatbot_studio_releases') IS NOT NULL AS studio_releases,
  to_regclass('public.chatbot_studio_release_approvals') IS NOT NULL AS studio_release_approvals,
  to_regclass('public.chatbot_studio_integrations') IS NOT NULL AS studio_integrations,
  to_regclass('public.chatbot_studio_audit_log') IS NOT NULL AS studio_audit_log,
  to_regclass('public.chatbot_workspaces') IS NOT NULL AS workspaces,
  to_regclass('public.chatbot_users') IS NOT NULL AS users,
  to_regclass('public.chatbot_workspace_members') IS NOT NULL AS workspace_members,
  to_regclass('public.chatbot_widget_conversations') IS NOT NULL AS widget_conversations,
  to_regclass('public.chatbot_widget_messages') IS NOT NULL AS widget_messages,
  to_regclass('public.chatbot_knowledge_documents') IS NOT NULL AS knowledge_documents,
  to_regclass('public.chatbot_knowledge_chunks') IS NOT NULL AS knowledge_chunks`;

export async function runReleaseReadiness(options: {
  environment?: NodeJS.ProcessEnv;
  database: () => SqlExecutor;
  now?: () => Date;
}) {
  const environment = options.environment ?? process.env;
  const generatedAt = (options.now?.() ?? new Date()).toISOString();
  const configuration = validateStagingEnvironment(environment);
  let database: {
    ready: boolean;
    code: string;
    identity?: Pick<DatabaseIdentity, "platformId" | "databaseInstanceId" | "environment" | "schemaVersion" | "databaseName">;
  } = { ready: false, code: "configuration_blocked" };
  let identity: DatabaseIdentity | null = null;

  if (configuration.valid) {
    try {
      const sql = options.database();
      identity = await verifyDatabaseBoundary(sql, environment);
      const rows = await sql.query(REQUIRED_SCHEMA_QUERY);
      const schema = rows[0] && typeof rows[0] === "object" ? Object.values(rows[0]) : [];
      database = schema.length === 24 && schema.every((value) => value === true)
        ? {
            ready: true,
            code: "database_boundary_and_schema_ready",
            identity: {
              platformId: identity.platformId,
              databaseInstanceId: identity.databaseInstanceId,
              environment: identity.environment,
              schemaVersion: identity.schemaVersion,
              databaseName: identity.databaseName,
            },
          }
        : { ready: false, code: "database_schema_incomplete" };
    } catch (error) {
      database = {
        ready: false,
        code: error instanceof DatabaseBoundaryError ? error.code : "database_unreachable",
      };
    }
  }

  let topology = { ready: false, code: "configuration_blocked" };
  if (configuration.valid && database.ready && identity) {
    try {
      buildPlatformTopology(identity, environment);
      topology = { ready: true, code: "central_topology_ready" };
    } catch (error) {
      topology = {
        ready: false,
        code: error instanceof PlatformTopologyError ? error.code : "central_topology_invalid",
      };
    }
  }

  return {
    readinessVersion: RELEASE_READINESS_VERSION,
    releaseCandidate: RELEASE_CANDIDATE,
    generatedAt,
    ready: configuration.valid && database.ready && topology.ready,
    components: {
      environment: configuration,
      database,
      topology,
      crmDelivery: {
        ready: configuration.valid,
        code: configuration.valid ? "crm_configuration_valid" : "configuration_blocked",
      },
    },
  };
}
