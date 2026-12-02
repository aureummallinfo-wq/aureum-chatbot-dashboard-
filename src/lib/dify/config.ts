import "server-only";

import { z } from "zod";

const EnabledSchema = z.enum(["true", "false"]);
const SecretSchema = z.string().trim().min(8).max(512);
const DatasetIdSchema = z.uuid();

export type DifyConfig = {
  enabled: boolean;
  baseUrl: string | null;
  appApiKey: string | null;
  knowledgeApiKey: string | null;
  datasetId: string | null;
};

export class DifyConfigurationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DifyConfigurationError";
    this.code = code;
  }
}

function normalizedBaseUrl(value: string, nodeEnvironment: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new DifyConfigurationError("dify_base_url_invalid", "DIFY_INTERNAL_BASE_URL must be a valid URL.");
  }

  if (url.username || url.password || url.search || url.hash) {
    throw new DifyConfigurationError(
      "dify_base_url_invalid",
      "DIFY_INTERNAL_BASE_URL cannot contain credentials, query parameters, or a fragment.",
    );
  }
  if (url.pathname.replace(/\/$/, "") !== "/v1") {
    throw new DifyConfigurationError("dify_base_url_invalid", "DIFY_INTERNAL_BASE_URL must end with /v1.");
  }

  const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
  if (url.protocol === "http:") {
    if (nodeEnvironment === "production") {
      throw new DifyConfigurationError("dify_https_required", "DIFY_INTERNAL_BASE_URL must use HTTPS in production.");
    }
    if (!loopbackHosts.has(url.hostname)) {
      throw new DifyConfigurationError(
        "dify_loopback_required",
        "Development HTTP is allowed only for a loopback Dify endpoint.",
      );
    }
  } else if (url.protocol !== "https:") {
    throw new DifyConfigurationError("dify_protocol_invalid", "DIFY_INTERNAL_BASE_URL must use HTTPS or local HTTP.");
  }

  return url.toString().replace(/\/$/, "");
}

function optionalSecret(value: string | undefined, variable: string) {
  if (!value?.trim()) return null;
  const parsed = SecretSchema.safeParse(value);
  if (!parsed.success) {
    throw new DifyConfigurationError("dify_secret_invalid", `${variable} is not a valid server credential.`);
  }
  return parsed.data;
}

export function difyConfigFromEnvironment(environment: NodeJS.ProcessEnv = process.env): DifyConfig {
  const exposedKey = Object.entries(environment).find(
    ([key, value]) => key.startsWith("NEXT_PUBLIC_DIFY_") && Boolean(value?.trim()),
  );
  if (exposedKey) {
    throw new DifyConfigurationError(
      "dify_public_secret_forbidden",
      "Dify credentials and configuration must never use NEXT_PUBLIC_* variables.",
    );
  }

  const enabledValue = environment.DIFY_ENABLED?.trim().toLowerCase() ?? "false";
  const enabled = EnabledSchema.safeParse(enabledValue);
  if (!enabled.success) {
    throw new DifyConfigurationError("dify_enabled_invalid", "DIFY_ENABLED must be true or false.");
  }

  const baseValue = environment.DIFY_INTERNAL_BASE_URL?.trim();
  const baseUrl = baseValue
    ? normalizedBaseUrl(baseValue, environment.NODE_ENV?.trim().toLowerCase() ?? "development")
    : null;
  const appApiKey = optionalSecret(environment.DIFY_AUREUM_APP_API_KEY, "DIFY_AUREUM_APP_API_KEY");
  const knowledgeApiKey = optionalSecret(environment.DIFY_KNOWLEDGE_API_KEY, "DIFY_KNOWLEDGE_API_KEY");

  const datasetValue = environment.DIFY_AUREUM_DATASET_ID?.trim();
  const datasetId = datasetValue ? DatasetIdSchema.safeParse(datasetValue) : null;
  if (datasetId && !datasetId.success) {
    throw new DifyConfigurationError("dify_dataset_invalid", "DIFY_AUREUM_DATASET_ID must be a UUID.");
  }

  if (enabled.data === "true" && (!baseUrl || !appApiKey)) {
    throw new DifyConfigurationError(
      "dify_runtime_incomplete",
      "Enabled Dify runtime requires its internal base URL and application API key.",
    );
  }
  if (Boolean(knowledgeApiKey) !== Boolean(datasetValue)) {
    throw new DifyConfigurationError(
      "dify_knowledge_incomplete",
      "Dify knowledge API key and dataset ID must be configured together.",
    );
  }

  return {
    enabled: enabled.data === "true",
    baseUrl,
    appApiKey,
    knowledgeApiKey,
    datasetId: datasetId?.success ? datasetId.data : null,
  };
}
