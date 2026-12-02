import {
  ToolWorkflowPlanSchema, ToolWorkflowReceiptSchema, TOOL_REGISTRY_VERSION, TOOL_WORKFLOW_VERSION,
  type ToolDefinition, type ToolNodeReceipt, type ToolWorkflowNode, type ToolWorkflowPlan,
} from "@/lib/tools/contracts";
import { TOOL_REGISTRY, toolByReference, toolReference } from "@/lib/tools/registry";

const phaseRank = { pre_session: 0, in_session: 1, post_session: 2 } as const;

export class ToolWorkflowValidationError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "ToolWorkflowValidationError";
  }
}

function fieldTypeMatches(type: ToolDefinition["input"][number]["type"], value: unknown) {
  if (type === "string") return typeof value === "string";
  if (type === "number") return typeof value === "number" && Number.isFinite(value);
  if (type === "boolean") return typeof value === "boolean";
  if (type === "string_array") return Array.isArray(value) && value.every((item) => typeof item === "string");
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateInput(node: ToolWorkflowNode, tool: ToolDefinition) {
  const declared = new Map(tool.input.map((field) => [field.name, field]));
  for (const field of tool.input) {
    if (field.required && node.input[field.name] === undefined) throw new ToolWorkflowValidationError("required_input_missing", `${node.id} is missing ${field.name}.`);
  }
  for (const [name, value] of Object.entries(node.input)) {
    const field = declared.get(name);
    if (!field) throw new ToolWorkflowValidationError("undeclared_input", `${node.id} contains undeclared input ${name}.`);
    if (!fieldTypeMatches(field.type, value)) throw new ToolWorkflowValidationError("input_type_invalid", `${node.id}.${name} does not match ${field.type}.`);
  }
}

export function validateToolWorkflow(raw: unknown, registry: readonly ToolDefinition[] = TOOL_REGISTRY): ToolWorkflowPlan {
  const plan = ToolWorkflowPlanSchema.parse(raw);
  const tools = new Map(registry.map((tool) => [toolReference(tool), tool]));
  const nodes = new Map<string, ToolWorkflowNode>();
  for (const node of plan.nodes) {
    if (nodes.has(node.id)) throw new ToolWorkflowValidationError("duplicate_node_id", `Duplicate workflow node ${node.id}.`);
    nodes.set(node.id, node);
    const tool = tools.get(node.toolRef);
    if (!tool) throw new ToolWorkflowValidationError("unknown_tool", `${node.toolRef} is not registered.`);
    if (!tool.allowedPhases.includes(node.phase)) throw new ToolWorkflowValidationError("phase_not_allowed", `${node.toolRef} cannot run during ${node.phase}.`);
    if (tool.effect === "write" && !node.idempotencyKey) throw new ToolWorkflowValidationError("idempotency_required", `${node.id} requires an idempotency key.`);
    validateInput(node, tool);
  }
  for (const node of plan.nodes) {
    for (const dependencyId of node.dependsOn) {
      const dependency = nodes.get(dependencyId);
      if (!dependency) throw new ToolWorkflowValidationError("dependency_missing", `${node.id} depends on unknown node ${dependencyId}.`);
      if (dependency.id === node.id) throw new ToolWorkflowValidationError("self_dependency", `${node.id} cannot depend on itself.`);
      if (phaseRank[dependency.phase] > phaseRank[node.phase]) throw new ToolWorkflowValidationError("phase_order_invalid", `${node.id} depends on a later workflow phase.`);
    }
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (node: ToolWorkflowNode) => {
    if (visiting.has(node.id)) throw new ToolWorkflowValidationError("cycle_detected", `Workflow cycle includes ${node.id}.`);
    if (visited.has(node.id)) return;
    visiting.add(node.id);
    node.dependsOn.forEach((id) => visit(nodes.get(id)!));
    visiting.delete(node.id);
    visited.add(node.id);
  };
  plan.nodes.forEach(visit);
  return plan;
}

export type ToolHandler = {
  mock: boolean;
  execute(input: {
    node: ToolWorkflowNode;
    dependencyOutputs: Readonly<Record<string, Record<string, unknown>>>;
    signal: AbortSignal;
  }): Promise<Record<string, unknown>>;
};

function safeOutput(tool: ToolDefinition, output: Record<string, unknown>) {
  return Object.fromEntries(tool.outputAllowlist.filter((key) => output[key] !== undefined).map((key) => [key, output[key]]));
}

async function attempt(handler: ToolHandler, node: ToolWorkflowNode, dependencies: Record<string, Record<string, unknown>>, timeoutMs: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new ToolWorkflowValidationError("tool_timeout", "Tool execution timed out.")); }, timeoutMs);
  });
  try {
    return await Promise.race([handler.execute({ node, dependencyOutputs: dependencies, signal: controller.signal }), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runNode(node: ToolWorkflowNode, tool: ToolDefinition, handler: ToolHandler, outputs: Record<string, Record<string, unknown>>): Promise<ToolNodeReceipt> {
  const started = performance.now();
  const dependencies = Object.fromEntries(node.dependsOn.map((id) => [id, outputs[id] ?? {}]));
  let attempts = 0;
  let errorCode = "tool_failed";
  while (attempts < tool.retry.maxAttempts) {
    attempts += 1;
    try {
      const output = safeOutput(tool, await attempt(handler, node, dependencies, tool.timeoutMs));
      outputs[node.id] = output;
      return { nodeId: node.id, toolRef: node.toolRef, phase: node.phase, status: "succeeded", attempts, durationMs: Math.max(0, performance.now() - started), output, errorCode: null };
    } catch (error) {
      errorCode = error instanceof ToolWorkflowValidationError ? error.code : "tool_failed";
      const retryable = errorCode === "tool_timeout" ? tool.retry.retryOn.includes("timeout") : tool.retry.retryOn.includes("retryable_error");
      if (!retryable) break;
    }
  }
  return { nodeId: node.id, toolRef: node.toolRef, phase: node.phase, status: errorCode === "tool_timeout" ? "timed_out" : "failed", attempts, durationMs: Math.max(0, performance.now() - started), output: {}, errorCode };
}

function batches(nodes: ToolWorkflowNode[], registry: Map<string, ToolDefinition>, maxParallel: number) {
  const pending = [...nodes];
  const result: ToolWorkflowNode[][] = [];
  while (pending.length) {
    const counts = new Map<string, number>();
    const batch: ToolWorkflowNode[] = [];
    for (let index = 0; index < pending.length && batch.length < maxParallel;) {
      const node = pending[index];
      const tool = registry.get(node.toolRef)!;
      const count = counts.get(node.toolRef) ?? 0;
      if (count < tool.concurrencyLimit) {
        batch.push(node); counts.set(node.toolRef, count + 1); pending.splice(index, 1);
      } else index += 1;
    }
    result.push(batch);
  }
  return result;
}

export async function executeToolWorkflow(raw: unknown, options: { handlers: Readonly<Record<string, ToolHandler>>; maxParallel?: number }) {
  const plan = validateToolWorkflow(raw);
  const registry = new Map(TOOL_REGISTRY.map((tool) => [toolReference(tool), tool]));
  for (const node of plan.nodes) {
    const tool = registry.get(node.toolRef)!;
    const handler = options.handlers[node.toolRef];
    if (!handler) throw new ToolWorkflowValidationError(tool.effect === "write" && tool.external ? "unmocked_external_write" : "handler_missing", `No test handler exists for ${node.toolRef}.`);
    if (tool.effect === "write" && tool.external && !handler.mock) throw new ToolWorkflowValidationError("unmocked_external_write", `${node.toolRef} must be mocked in test mode.`);
  }

  const outputs: Record<string, Record<string, unknown>> = {};
  const receipts = new Map<string, ToolNodeReceipt>();
  const pending = new Set(plan.nodes.map((node) => node.id));
  const nodes = new Map(plan.nodes.map((node) => [node.id, node]));
  while (pending.size) {
    const ready = [...pending].map((id) => nodes.get(id)!).filter((node) => node.dependsOn.every((id) => receipts.has(id)));
    if (!ready.length) throw new ToolWorkflowValidationError("workflow_stalled", "The workflow could not make progress.");
    for (const batch of batches(ready, registry, Math.min(Math.max(options.maxParallel ?? 4, 1), 12))) {
      const settled = await Promise.all(batch.map(async (node) => {
        const dependencyFailed = node.dependsOn.some((id) => receipts.get(id)?.status !== "succeeded");
        if (dependencyFailed) return { nodeId: node.id, toolRef: node.toolRef, phase: node.phase, status: "skipped", attempts: 0, durationMs: 0, output: {}, errorCode: "dependency_failed" } satisfies ToolNodeReceipt;
        return runNode(node, registry.get(node.toolRef)!, options.handlers[node.toolRef], outputs);
      }));
      settled.forEach((receipt) => { receipts.set(receipt.nodeId, receipt); pending.delete(receipt.nodeId); });
    }
  }
  const ordered = plan.nodes.map((node) => receipts.get(node.id)!);
  return ToolWorkflowReceiptSchema.parse({
    registryVersion: TOOL_REGISTRY_VERSION, workflowVersion: TOOL_WORKFLOW_VERSION, mode: "test",
    status: ordered.every((receipt) => receipt.status === "succeeded") ? "succeeded" : "failed", receipts: ordered,
  });
}

export function registeredTool(reference: string) {
  return toolByReference(reference);
}

