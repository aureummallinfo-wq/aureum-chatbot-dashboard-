import { z } from "zod";
import {
  DatabaseEnvironmentSchema,
  type DatabaseIdentity,
} from "@/lib/db/identity";

export const PLATFORM_TOPOLOGY_VERSION = "aureum-central-topology-2026-11-30.v1" as const;

const OriginSchema = z.string().trim().transform((value, context) => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.origin !== value || url.pathname !== "/" || url.search || url.hash) {
      context.addIssue({ code: "custom", message: "An exact HTTPS origin is required." });
      return z.NEVER;
    }
    return url.origin;
  } catch {
    context.addIssue({ code: "custom", message: "An exact HTTPS origin is required." });
    return z.NEVER;
  }
});

export const CentralServerEnvironmentSchema = z.object({
  serverId: z.string().trim().regex(/^[a-z][a-z0-9-]{2,62}$/),
  publicBaseUrl: OriginSchema,
  deploymentEnvironment: DatabaseEnvironmentSchema,
  serverRegion: z.string().trim().regex(/^[a-z0-9-]{2,32}$/),
  crmSyncUrl: z.url(),
});

export class PlatformTopologyError extends Error {
  constructor(readonly code: string) {
    super("The central platform topology is invalid.");
    this.name = "PlatformTopologyError";
  }
}

export function centralServerEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  if (environment.CRM_DATABASE_URL?.trim()) {
    throw new PlatformTopologyError("direct_crm_database_access_forbidden");
  }
  const parsed = CentralServerEnvironmentSchema.safeParse({
    serverId: environment.CHATBOT_SERVER_ID,
    publicBaseUrl: environment.CHATBOT_PUBLIC_BASE_URL,
    deploymentEnvironment: environment.CHATBOT_DEPLOYMENT_ENVIRONMENT,
    serverRegion: environment.CHATBOT_SERVER_REGION,
    crmSyncUrl: environment.CRM_SYNC_URL,
  });
  if (!parsed.success) throw new PlatformTopologyError("central_server_configuration_invalid");
  const crmUrl = new URL(parsed.data.crmSyncUrl);
  if (crmUrl.protocol !== "https:") throw new PlatformTopologyError("crm_sync_url_must_be_https");
  if (crmUrl.origin === parsed.data.publicBaseUrl) {
    throw new PlatformTopologyError("crm_and_chatbot_origins_must_be_distinct");
  }
  if (environment.VERCEL_REGION?.trim() && environment.VERCEL_REGION.trim() !== parsed.data.serverRegion) {
    throw new PlatformTopologyError("server_region_mismatch");
  }
  return parsed.data;
}

export function buildPlatformTopology(
  identity: DatabaseIdentity,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const server = centralServerEnvironment(environment);
  if (identity.environment !== server.deploymentEnvironment) {
    throw new PlatformTopologyError("server_database_environment_mismatch");
  }
  return {
    topologyVersion: PLATFORM_TOPOLOGY_VERSION,
    server: {
      id: server.serverId,
      role: "central_api_and_control_plane",
      framework: "nextjs_route_handlers",
      computeModel: "stateless_functions",
      publicBaseUrl: server.publicBaseUrl,
      environment: server.deploymentEnvironment,
      region: server.serverRegion,
    },
    database: {
      providerClass: "serverless_postgresql",
      logicalName: identity.databaseName,
      instanceId: identity.databaseInstanceId,
      purpose: identity.databasePurpose,
      environment: identity.environment,
      schemaVersion: identity.schemaVersion,
      owns: ["conversations", "transcripts", "outbox", "operations", "incidents"],
    },
    crm: {
      integrationBoundary: "signed_https_outbox",
      syncOrigin: new URL(server.crmSyncUrl).origin,
      directDatabaseAccess: false,
      owns: ["leads", "assignments", "pipeline", "sales_tasks", "sales_outcomes"],
    },
    channels: {
      active: ["website"],
      planned: ["whatsapp", "messenger", "instagram"],
    },
  } as const;
}
