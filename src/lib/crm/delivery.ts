import { createHmac } from "node:crypto";
import { z } from "zod";
import type { CrmOutboxEvent } from "@/lib/crm/contracts";

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export class CrmDeliveryError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean,
    readonly httpStatus: number | null = null,
  ) {
    super(code);
    this.name = "CrmDeliveryError";
  }
}

export const CrmDeliveryConfigSchema = z.object({
  url: z.url().refine((value) => new URL(value).protocol === "https:", "CRM_SYNC_URL must use HTTPS."),
  secret: z.string().min(32),
  timeoutMs: z.number().int().min(1_000).max(30_000).default(10_000),
});

export type CrmDeliveryClient = {
  deliver(event: CrmOutboxEvent): Promise<{ httpStatus: number }>;
};

export function createCrmDeliveryClient(
  configInput: z.input<typeof CrmDeliveryConfigSchema>,
  fetchImpl: FetchLike = fetch,
): CrmDeliveryClient {
  const config = CrmDeliveryConfigSchema.parse(configInput);

  return {
    async deliver(event) {
      const body = JSON.stringify(event.payload);
      const signature = createHmac("sha256", config.secret).update(body, "utf8").digest("hex");
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

      try {
        const response = await fetchImpl(config.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": event.idempotencyKey,
            "X-Aureum-Event-Id": event.eventId,
            "X-Aureum-Signature": `sha256=${signature}`,
          },
          body,
          signal: controller.signal,
        });

        if (response.ok) return { httpStatus: response.status };
        if (response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500) {
          throw new CrmDeliveryError(`crm_http_${response.status}`, true, response.status);
        }
        throw new CrmDeliveryError(`crm_http_${response.status}`, false, response.status);
      } catch (error) {
        if (error instanceof CrmDeliveryError) throw error;
        if (controller.signal.aborted) throw new CrmDeliveryError("crm_timeout", true);
        throw new CrmDeliveryError("crm_network_error", true);
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

export function crmDeliveryClientFromEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  return createCrmDeliveryClient({
    url: environment.CRM_SYNC_URL ?? "",
    secret: environment.CRM_SYNC_SECRET ?? "",
    timeoutMs: 10_000,
  });
}
