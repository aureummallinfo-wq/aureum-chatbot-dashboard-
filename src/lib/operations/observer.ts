import {
  OperationalEventSchema,
  type OperationalEvent,
  type OperationName,
  type OperationsStore,
} from "@/lib/operations/contracts";
import type { AgentRuntimePin } from "@/lib/agents/contracts";
import { getOperationsStore } from "@/lib/operations/neon-store";

export function outcomeForStatus(statusCode: number): OperationalEvent["outcome"] {
  if (statusCode >= 500) return "server_error";
  if (statusCode >= 400) return "client_error";
  return "success";
}

export async function withOperationalEvent(options: {
  operation: OperationName;
  method: OperationalEvent["method"];
  handler: () => Promise<Response>;
  store?: Pick<OperationsStore, "recordEvent">;
  now?: () => Date;
  agentApplicable?: boolean;
  agent?: () => AgentRuntimePin | null;
}) {
  const now = options.now ?? (() => new Date());
  const startedAt = now();
  let statusCode = 500;
  try {
    const result = await options.handler();
    statusCode = result.status;
    return result;
  } finally {
    const completedAt = now();
    const agent = options.agent?.() ?? null;
    const event = OperationalEventSchema.parse({
      operation: options.operation,
      method: options.method,
      statusCode,
      durationMs: Math.max(0, completedAt.getTime() - startedAt.getTime()),
      outcome: outcomeForStatus(statusCode),
      occurredAt: completedAt,
      agentContext: agent ? "tagged" : options.agentApplicable ? "unavailable" : "not_applicable",
      agentVersionId: agent?.versionId ?? null,
      agentVersion: agent?.version ?? null,
    });
    try {
      await (options.store ?? getOperationsStore()).recordEvent(event);
    } catch (error) {
      console.error("operational_event_record_failed", { error: error instanceof Error ? error.name : "unknown" });
    }
  }
}
