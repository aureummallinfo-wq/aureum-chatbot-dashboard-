import { z } from "zod";
import { CompiledFlowSchema, type CompiledFlow, type FlowEdge, type FlowNode } from "@/lib/flows/contracts";

export const FlowRuntimeStateSchema = z.object({
  currentNodeId: z.string(), status: z.enum(["active", "waiting", "completed"]),
  variables: z.record(z.string(), z.unknown()), loopCounts: z.record(z.string(), z.number().int().nonnegative()),
  trace: z.array(z.string()).max(500),
});
export type FlowRuntimeState = z.infer<typeof FlowRuntimeStateSchema>;

export class FlowRuntimeError extends Error {}

function predicateMatches(edge: FlowEdge, variables: Record<string, unknown>) {
  if (!edge.predicate) return false;
  const actual = variables[edge.predicate.variable];
  const expected = edge.predicate.value;
  switch (edge.predicate.operator) {
    case "equals": return actual === expected;
    case "not_equals": return actual !== expected;
    case "contains": return typeof actual === "string" && typeof expected === "string" && actual.includes(expected);
    case "exists": return actual !== undefined && actual !== null && actual !== "";
    case "greater_than": return typeof actual === "number" && typeof expected === "number" && actual > expected;
    case "less_than": return typeof actual === "number" && typeof expected === "number" && actual < expected;
  }
}

function chooseEdge(node: FlowNode, outgoing: FlowEdge[], outcome: "always" | "success" | "error", variables: Record<string, unknown>) {
  if (node.type === "condition") return outgoing.find((edge) => edge.kind === "match" && predicateMatches(edge, variables))
    ?? outgoing.find((edge) => edge.kind === "fallback");
  return outgoing.find((edge) => edge.kind === outcome) ?? outgoing.find((edge) => edge.kind === "always");
}

function move(state: FlowRuntimeState, edge: FlowEdge) {
  const count = (state.loopCounts[edge.id] ?? 0) + 1;
  if (edge.loopLimit && count > edge.loopLimit) throw new FlowRuntimeError("flow_loop_limit_exceeded");
  return FlowRuntimeStateSchema.parse({
    ...state, currentNodeId: edge.to, status: "active",
    loopCounts: { ...state.loopCounts, [edge.id]: count }, trace: [...state.trace, `edge:${edge.id}`],
  });
}

export function startFlow(raw: unknown): FlowRuntimeState {
  const compiled = CompiledFlowSchema.parse(raw);
  return FlowRuntimeStateSchema.parse({ currentNodeId: compiled.entryNodeId, status: "active", variables: {}, loopCounts: {}, trace: [] });
}

export function executeFlow(rawCompiled: unknown, rawState: unknown, resume?: { outcome: "success" | "error"; variables?: Record<string, unknown> }) {
  const compiled: CompiledFlow = CompiledFlowSchema.parse(rawCompiled);
  let state = FlowRuntimeStateSchema.parse(rawState);
  const nodes = new Map(compiled.nodes.map((node) => [node.id, node]));
  const edges = new Map(compiled.edges.map((edge) => [edge.id, edge]));
  if (resume) {
    const node = nodes.get(state.currentNodeId);
    if (!node || state.status !== "waiting") throw new FlowRuntimeError("flow_not_waiting");
    const outgoing = (compiled.adjacency[node.id] ?? []).map((id) => edges.get(id)!);
    const selected = chooseEdge(node, outgoing, resume.outcome, { ...state.variables, ...(resume.variables ?? {}) });
    if (!selected) throw new FlowRuntimeError("flow_resume_edge_missing");
    state = move({ ...state, variables: { ...state.variables, ...(resume.variables ?? {}) } }, selected);
  }
  for (let transitions = 0; transitions < 100; transitions += 1) {
    const node = nodes.get(state.currentNodeId);
    if (!node) throw new FlowRuntimeError("flow_node_missing");
    state = FlowRuntimeStateSchema.parse({ ...state, trace: [...state.trace, `node:${node.id}`] });
    if (node.type === "end") return { state: { ...state, status: "completed" as const }, action: { type: "complete" as const, outcome: node.outcome } };
    const outgoing = (compiled.adjacency[node.id] ?? []).map((id) => edges.get(id)!);
    if (node.type === "start" || node.type === "condition") {
      const selected = chooseEdge(node, outgoing, "always", state.variables);
      if (!selected) throw new FlowRuntimeError("flow_edge_missing");
      state = move(state, selected);
      continue;
    }
    const action = node.type === "registration_consent" ? { type: "collect_registration_consent" as const, node }
      : node.type === "ai_conversation" ? { type: "generate_ai_response" as const, node }
      : node.type === "deterministic_message" ? { type: "send_deterministic_message" as const, node }
      : node.type === "knowledge_scope" ? { type: "set_knowledge_scope" as const, node }
      : node.type === "tool_call" ? { type: "invoke_tool" as const, node }
      : node.type === "variable_extract" ? { type: "extract_variables" as const, node }
      : node.type === "subflow" ? { type: "invoke_subflow" as const, node }
      : { type: "request_crm_action" as const, node };
    return { state: FlowRuntimeStateSchema.parse({ ...state, status: "waiting" }), action };
  }
  throw new FlowRuntimeError("flow_transition_limit_exceeded");
}
