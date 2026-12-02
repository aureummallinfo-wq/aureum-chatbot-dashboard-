import "server-only";

import { z } from "zod";
import { difyConfigFromEnvironment, type DifyConfig } from "@/lib/dify/config";
import {
  DifyChatBlockingResponseSchema,
  DifyChatInputSchema,
  DifyEngineStatusSchema,
  DifyErrorResponseSchema,
  DifyParametersSchema,
  type DifyChatBlockingResponse,
  type DifyChatInput,
  type DifyEngineStatus,
  type DifyParameters,
} from "@/lib/dify/contracts";

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const DEFAULT_MAX_RESPONSE_BYTES = 128 * 1_024;
const DEFAULT_MAX_CONCURRENT_REQUESTS = 8;
const bulkhead = { activeRequests: 0 };

type DifyClientErrorCode =
  | "dify_disabled"
  | "dify_configuration_error"
  | "dify_authentication_failed"
  | "dify_rate_limited"
  | "dify_request_rejected"
  | "dify_capacity_exceeded"
  | "dify_timeout"
  | "dify_unavailable"
  | "dify_invalid_response";

export class DifyClientError extends Error {
  readonly code: DifyClientErrorCode;
  readonly httpStatus: number | null;
  readonly retryable: boolean;
  readonly upstreamCode: string | null;

  constructor(options: {
    code: DifyClientErrorCode;
    message: string;
    httpStatus?: number | null;
    retryable?: boolean;
    upstreamCode?: string | null;
  }) {
    super(options.message);
    this.name = "DifyClientError";
    this.code = options.code;
    this.httpStatus = options.httpStatus ?? null;
    this.retryable = options.retryable ?? false;
    this.upstreamCode = options.upstreamCode ?? null;
  }
}

function runtimeConfigured(config: DifyConfig) {
  return Boolean(config.baseUrl && config.appApiKey);
}

function errorForStatus(status: number, upstreamCode: string | null) {
  if (status === 401 || status === 403) {
    return new DifyClientError({
      code: "dify_authentication_failed",
      message: "The private AI engine rejected its server credential.",
      httpStatus: status,
      upstreamCode,
    });
  }
  if (status === 429) {
    return new DifyClientError({
      code: "dify_rate_limited",
      message: "The private AI engine is temporarily at capacity.",
      httpStatus: status,
      retryable: true,
      upstreamCode,
    });
  }
  if (status >= 500) {
    return new DifyClientError({
      code: "dify_unavailable",
      message: "The private AI engine is temporarily unavailable.",
      httpStatus: status,
      retryable: true,
      upstreamCode,
    });
  }
  return new DifyClientError({
    code: "dify_request_rejected",
    message: "The private AI engine rejected the request.",
    httpStatus: status,
    upstreamCode,
  });
}

async function boundedResponseJson(response: Response, maxBytes: number) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel();
    return { payload: null, tooLarge: true } as const;
  }

  if (!response.body) return { payload: null, tooLarge: false } as const;

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { payload: null, tooLarge: true } as const;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      payload: JSON.parse(new TextDecoder().decode(body)) as unknown,
      tooLarge: false,
    } as const;
  } catch {
    return { payload: null, tooLarge: false } as const;
  }
}

export function createDifyClient(options: {
  config: DifyConfig;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  maxResponseBytes?: number;
  maxConcurrentRequests?: number;
  now?: () => number;
}) {
  const config = options.config;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const maxConcurrentRequests = options.maxConcurrentRequests ?? DEFAULT_MAX_CONCURRENT_REQUESTS;
  const now = options.now ?? Date.now;

  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 120_000) {
    throw new DifyClientError({
      code: "dify_configuration_error",
      message: "The private AI engine timeout is invalid.",
    });
  }
  if (!Number.isInteger(maxResponseBytes) || maxResponseBytes < 1_024 || maxResponseBytes > 1_048_576) {
    throw new DifyClientError({
      code: "dify_configuration_error",
      message: "The private AI engine response limit is invalid.",
    });
  }
  if (!Number.isInteger(maxConcurrentRequests) || maxConcurrentRequests < 1 || maxConcurrentRequests > 64) {
    throw new DifyClientError({
      code: "dify_configuration_error",
      message: "The private AI engine concurrency limit is invalid.",
    });
  }

  async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}) {
    if (!config.enabled) {
      throw new DifyClientError({ code: "dify_disabled", message: "The private AI engine is disabled." });
    }
    if (!config.baseUrl || !config.appApiKey) {
      throw new DifyClientError({
        code: "dify_configuration_error",
        message: "The private AI engine is not fully configured.",
      });
    }
    if (bulkhead.activeRequests >= maxConcurrentRequests) {
      throw new DifyClientError({
        code: "dify_capacity_exceeded",
        message: "The private AI engine request limit is currently full.",
        retryable: true,
      });
    }

    bulkhead.activeRequests += 1;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${config.appApiKey}`);
    headers.set("Accept", "application/json");
    if (init.body) headers.set("Content-Type", "application/json");
    try {
      const response = await fetchImpl(`${config.baseUrl}${path}`, {
        ...init,
        headers,
        cache: "no-store",
        signal: controller.signal,
      });

      const body = await boundedResponseJson(response, maxResponseBytes);
      if (!response.ok) {
        const errorPayload = body.tooLarge
          ? null
          : DifyErrorResponseSchema.safeParse(body.payload);
        throw errorForStatus(
          response.status,
          errorPayload?.success ? errorPayload.data.code ?? null : null,
        );
      }
      if (body.tooLarge) {
        throw new DifyClientError({
          code: "dify_invalid_response",
          message: "The private AI engine returned an invalid response.",
          httpStatus: response.status,
        });
      }

      const parsed = schema.safeParse(body.payload);
      if (!parsed.success) {
        throw new DifyClientError({
          code: "dify_invalid_response",
          message: "The private AI engine returned an invalid response.",
          httpStatus: response.status,
        });
      }
      return parsed.data;
    } catch (error) {
      if (error instanceof DifyClientError) throw error;
      if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        throw new DifyClientError({
          code: "dify_timeout",
          message: "The private AI engine timed out.",
          retryable: true,
        });
      }
      throw new DifyClientError({
        code: "dify_unavailable",
        message: "The private AI engine could not be reached.",
        retryable: true,
      });
    } finally {
      clearTimeout(timeout);
      bulkhead.activeRequests -= 1;
    }
  }

  async function getAppParameters(): Promise<DifyParameters> {
    return request("/parameters", DifyParametersSchema, { method: "GET" });
  }

  async function sendChatMessage(rawInput: DifyChatInput): Promise<DifyChatBlockingResponse> {
    const input = DifyChatInputSchema.parse(rawInput);
    return request("/chat-messages", DifyChatBlockingResponseSchema, {
      method: "POST",
      body: JSON.stringify({
        inputs: input.inputs,
        query: input.query,
        user: input.user,
        response_mode: "blocking",
        auto_generate_name: false,
        ...(input.conversationId ? { conversation_id: input.conversationId } : {}),
        ...(input.workflowId ? { workflow_id: input.workflowId } : {}),
      }),
    });
  }

  async function status(): Promise<DifyEngineStatus> {
    if (!config.enabled) {
      return DifyEngineStatusSchema.parse({
        enabled: false,
        configured: runtimeConfigured(config),
        ready: false,
        code: "disabled",
        latencyMs: null,
        httpStatus: null,
      });
    }
    if (!runtimeConfigured(config)) {
      return DifyEngineStatusSchema.parse({
        enabled: true,
        configured: false,
        ready: false,
        code: "configuration_error",
        latencyMs: null,
        httpStatus: null,
      });
    }

    const startedAt = now();
    try {
      await getAppParameters();
      return DifyEngineStatusSchema.parse({
        enabled: true,
        configured: true,
        ready: true,
        code: "ready",
        latencyMs: Math.max(0, Math.round(now() - startedAt)),
        httpStatus: 200,
      });
    } catch (error) {
      const clientError = error instanceof DifyClientError ? error : null;
      const code = clientError?.code === "dify_authentication_failed"
        ? "authentication_error"
        : clientError?.code === "dify_rate_limited"
          ? "rate_limited"
          : clientError?.code === "dify_timeout"
            ? "timeout"
            : clientError?.code === "dify_invalid_response"
              ? "invalid_response"
              : "unavailable";
      return DifyEngineStatusSchema.parse({
        enabled: true,
        configured: true,
        ready: false,
        code,
        latencyMs: Math.max(0, Math.round(now() - startedAt)),
        httpStatus: clientError?.httpStatus ?? null,
      });
    }
  }

  return { getAppParameters, sendChatMessage, status };
}

export function difyClientFromEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  return createDifyClient({ config: difyConfigFromEnvironment(environment) });
}
