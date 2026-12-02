import "server-only";

import { CRM_MAX_DELIVERY_ATTEMPTS } from "@/lib/crm/contracts";
import { expectedDatabaseBoundaryFromEnvironment } from "@/lib/db/identity";
import { CHANNEL_RELEASE_STATE, PRODUCT_CONTRACT } from "@/lib/platform/contract";
import { SESSION_CONTRACT_VERSION, SESSION_IDLE_TIMEOUT_MINUTES } from "@/lib/sessions/contracts";

export const CONVERSATION_WORKSPACE_VERSION = "aureum-conversation-workspace-2026-12-01.v1" as const;

function crmReady(environment: NodeJS.ProcessEnv) {
  try {
    const url = new URL(environment.CRM_SYNC_URL ?? "");
    return url.protocol === "https:" && (environment.CRM_SYNC_SECRET?.trim().length ?? 0) >= 16;
  } catch {
    return false;
  }
}

export function getConversationWorkspaceReadiness(environment: NodeJS.ProcessEnv = process.env) {
  let databaseConfigured = false;
  try {
    expectedDatabaseBoundaryFromEnvironment(environment);
    databaseConfigured = true;
  } catch {
    databaseConfigured = false;
  }

  const crmConfigured = crmReady(environment);
  return {
    workspaceVersion: CONVERSATION_WORKSPACE_VERSION,
    sessionContractVersion: SESSION_CONTRACT_VERSION,
    state: databaseConfigured && crmConfigured ? "api_ready" as const : "activation_gated" as const,
    databaseConfigured,
    crmConfigured,
    browserIdentityConfigured: false,
    liveDataVisible: false,
    activeChannels: Object.entries(CHANNEL_RELEASE_STATE).filter(([, state]) => state === "active").map(([channel]) => channel),
    plannedChannels: Object.entries(CHANNEL_RELEASE_STATE).filter(([, state]) => state === "planned").map(([channel]) => channel),
    sessionIdleMinutes: SESSION_IDLE_TIMEOUT_MINUTES,
    crmMaxAttempts: CRM_MAX_DELIVERY_ATTEMPTS,
    replyMode: PRODUCT_CONTRACT.replyMode,
    retention: PRODUCT_CONTRACT.retention,
  };
}
