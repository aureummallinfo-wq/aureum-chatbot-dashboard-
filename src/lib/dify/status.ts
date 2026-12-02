import "server-only";

import { createDifyClient } from "@/lib/dify/client";
import {
  DifyConfigurationError,
  difyConfigFromEnvironment,
  type DifyConfig,
} from "@/lib/dify/config";
import type { DifyEngineStatus as DifyServiceStatus } from "@/lib/dify/contracts";

export type DifyEngineStatus = {
  state: "disabled" | "unconfigured" | "online" | "offline";
  enabled: boolean;
  configured: boolean;
  reachable: boolean;
  code: DifyServiceStatus["code"];
  latencyMs: number | null;
  endpoint: string;
  checkedAt: string;
};

export type DifyKnowledgeStatus = {
  state: "disabled" | "unconfigured" | "configured";
  enabled: boolean;
  configured: boolean;
  code: "disabled" | "configuration_error" | "credentials_missing" | "configured";
};

type DifyStatusClient = {
  status(): Promise<DifyServiceStatus>;
};

type DifyEngineStatusOptions = {
  environment?: NodeJS.ProcessEnv;
  now?: () => Date;
  createClient?: (config: DifyConfig) => DifyStatusClient;
};

const DEFAULT_PRIVATE_ENDPOINT = "http://127.0.0.1:3100/v1";

export function getDifyKnowledgeStatus(
  environment: NodeJS.ProcessEnv = process.env,
): DifyKnowledgeStatus {
  let config: DifyConfig;
  try {
    config = difyConfigFromEnvironment(environment);
  } catch (error) {
    if (!(error instanceof DifyConfigurationError)) throw error;
    return {
      state: "unconfigured",
      enabled: environment.DIFY_ENABLED?.trim().toLowerCase() === "true",
      configured: false,
      code: "configuration_error",
    };
  }

  const configured = Boolean(config.knowledgeApiKey && config.datasetId);
  if (!config.enabled) {
    return { state: "disabled", enabled: false, configured, code: "disabled" };
  }
  if (!configured) {
    return { state: "unconfigured", enabled: true, configured: false, code: "credentials_missing" };
  }
  return { state: "configured", enabled: true, configured: true, code: "configured" };
}

function safeEndpointLabel(value: string) {
  try {
    const url = new URL(value);
    const pathname = url.pathname.replace(/\/$/, "");
    if (!["http:", "https:"].includes(url.protocol) || pathname !== "/v1") {
      return DEFAULT_PRIVATE_ENDPOINT;
    }
    return `${url.protocol}//${url.host}${pathname}`;
  } catch {
    return DEFAULT_PRIVATE_ENDPOINT;
  }
}

export async function getDifyEngineStatus(
  options: DifyEngineStatusOptions = {},
): Promise<DifyEngineStatus> {
  const environment = options.environment ?? process.env;
  const checkedAt = (options.now ?? (() => new Date()))().toISOString();
  const configuredValue = environment.DIFY_INTERNAL_BASE_URL?.trim();
  const endpoint = safeEndpointLabel(configuredValue || DEFAULT_PRIVATE_ENDPOINT);
  const enabled = environment.DIFY_ENABLED?.trim().toLowerCase() === "true";

  let config: DifyConfig;
  try {
    config = difyConfigFromEnvironment(environment);
  } catch (error) {
    if (!(error instanceof DifyConfigurationError)) throw error;
    return {
      state: "unconfigured",
      enabled,
      configured: false,
      reachable: false,
      code: "configuration_error",
      latencyMs: null,
      endpoint,
      checkedAt,
    };
  }

  try {
    const client = options.createClient?.(config)
      ?? createDifyClient({ config, timeoutMs: 1_500 });
    const serviceStatus = await client.status();
    const state = !serviceStatus.enabled
      ? "disabled"
      : !serviceStatus.configured
        ? "unconfigured"
        : serviceStatus.ready
          ? "online"
          : "offline";

    return {
      state,
      enabled: serviceStatus.enabled,
      configured: serviceStatus.configured,
      reachable: serviceStatus.ready,
      code: serviceStatus.code,
      latencyMs: serviceStatus.latencyMs,
      endpoint,
      checkedAt,
    };
  } catch {
    return {
      state: config.enabled ? "offline" : "disabled",
      enabled: config.enabled,
      configured: Boolean(config.baseUrl && config.appApiKey),
      reachable: false,
      code: config.enabled ? "unavailable" : "disabled",
      latencyMs: null,
      endpoint,
      checkedAt,
    };
  }
}
