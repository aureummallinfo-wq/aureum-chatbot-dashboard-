import { canonicalJson, contentChecksum } from "@/lib/studio/service";
import {
  CompiledFlowSchema, FlowGraphSchema, FlowValidationReportSchema,
  type CompiledFlow, type FlowEdge, type FlowGraph, type FlowNode, type FlowReferenceCatalog,
  type FlowValidationReport,
} from "@/lib/flows/contracts";

export class FlowValidationError extends Error {
  constructor(readonly report: FlowValidationReport) {
    super("The conversation flow failed validation.");
    this.name = "FlowValidationError";
  }
}

function issue(code: string, message: string, nodeId: string | null = null, edgeId: string | null = null) {
  return { code, severity: "error" as const, message, nodeId, edgeId };
}

function reachable(start: string, adjacency: Map<string, FlowEdge[]>) {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length) {
    const current = queue.shift()!;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const edge of adjacency.get(current) ?? []) queue.push(edge.to);
  }
  return seen;
}

function dominators(start: string, nodes: FlowNode[], predecessors: Map<string, string[]>) {
  const all = new Set(nodes.map((node) => node.id));
  const result = new Map(nodes.map((node) => [node.id, node.id === start ? new Set([start]) : new Set(all)]));
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.id === start) continue;
      const parents = predecessors.get(node.id) ?? [];
      const intersection = parents.length
        ? new Set([...result.get(parents[0])!].filter((value) => parents.slice(1).every((parent) => result.get(parent)!.has(value))))
        : new Set<string>();
      intersection.add(node.id);
      if (canonicalJson([...intersection].sort()) !== canonicalJson([...result.get(node.id)!].sort())) {
        result.set(node.id, intersection);
        changed = true;
      }
    }
  }
  return result;
}

export function validateFlowGraph(raw: unknown, references: FlowReferenceCatalog): { graph: FlowGraph; report: FlowValidationReport } {
  const graph = FlowGraphSchema.parse(raw);
  const issues = [] as ReturnType<typeof issue>[];
  const nodesById = new Map<string, FlowNode>();
  for (const node of graph.nodes) {
    if (nodesById.has(node.id)) issues.push(issue("duplicate_node_id", "Node IDs must be unique.", node.id));
    nodesById.set(node.id, node);
  }
  const edgeIds = new Set<string>();
  const adjacency = new Map<string, FlowEdge[]>();
  const predecessors = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) issues.push(issue("duplicate_edge_id", "Edge IDs must be unique.", null, edge.id));
    edgeIds.add(edge.id);
    if (!nodesById.has(edge.from) || !nodesById.has(edge.to)) {
      issues.push(issue("unresolved_edge_node", "Every edge endpoint must reference an existing node.", null, edge.id));
      continue;
    }
    adjacency.set(edge.from, [...(adjacency.get(edge.from) ?? []), edge]);
    predecessors.set(edge.to, [...(predecessors.get(edge.to) ?? []), edge.from]);
  }
  const starts = graph.nodes.filter((node) => node.type === "start");
  if (starts.length !== 1) issues.push(issue("start_node_count", "A flow requires exactly one start node."));
  const startId = starts.length === 1 ? starts[0].id : null;
  const reachableNodes = startId ? reachable(startId, adjacency) : new Set<string>();
  const declaredVariables = new Set<string>();
  for (const node of graph.nodes) {
    if (node.type === "registration_consent") node.requiredFields.forEach((name) => declaredVariables.add(name));
    if (node.type === "variable_extract") node.variables.forEach((variable) => declaredVariables.add(variable.name));
  }
  for (const edge of graph.edges) {
    if (edge.kind === "match" && edge.predicate && !declaredVariables.has(edge.predicate.variable)) {
      issues.push(issue("predicate_variable_undeclared", "Condition predicates must use a registered or extracted variable.", null, edge.id));
    }
  }
  for (const node of graph.nodes) {
    if (startId && !reachableNodes.has(node.id)) issues.push(issue("unreachable_node", "Every node must be reachable from the start node.", node.id));
    const outgoing = adjacency.get(node.id) ?? [];
    if (node.type === "end" && outgoing.length) issues.push(issue("end_has_outgoing_edge", "End nodes cannot have outgoing edges.", node.id));
    if (node.type !== "end" && outgoing.length === 0) issues.push(issue("missing_outgoing_edge", "Every non-end node requires an outgoing edge.", node.id));
    if (node.type === "start" && (predecessors.get(node.id) ?? []).length) {
      issues.push(issue("start_has_incoming_edge", "The start node cannot have incoming edges.", node.id));
    }
    if (node.type === "registration_consent" && new Set(node.requiredFields).size !== node.requiredFields.length) {
      issues.push(issue("duplicate_registration_field", "Registration fields must be unique.", node.id));
    }
    if (node.type === "condition") {
      if (outgoing.filter((edge) => edge.kind === "fallback").length !== 1) {
        issues.push(issue("condition_fallback_count", "Condition nodes require exactly one fallback edge.", node.id));
      }
      if (outgoing.filter((edge) => edge.kind === "match").length < 1) {
        issues.push(issue("condition_match_missing", "Condition nodes require at least one match edge.", node.id));
      }
      if (outgoing.some((edge) => !["match", "fallback"].includes(edge.kind))) {
        issues.push(issue("condition_edge_kind", "Condition nodes may use only match and fallback edges.", node.id));
      }
    }
    if (node.type === "tool_call") {
      if (outgoing.filter((edge) => edge.kind === "success").length !== 1 || outgoing.filter((edge) => edge.kind === "error").length !== 1) {
        issues.push(issue("tool_result_edges", "Tool nodes require exactly one success and one error edge.", node.id));
      }
      if (outgoing.some((edge) => !["success", "error"].includes(edge.kind))) {
        issues.push(issue("tool_edge_kind", "Tool nodes may use only success and error edges.", node.id));
      }
      if (node.operation === "write" && !node.idempotencyRequired) {
        issues.push(issue("write_tool_not_idempotent", "Write tools must require idempotency.", node.id));
      }
      if (!references.approvedTools.has(`${node.toolKey}@${node.toolVersion}`)) {
        issues.push(issue("unapproved_tool_reference", "Tool references must resolve to an approved version.", node.id));
      }
    }
    if ((node.type === "knowledge_scope" || node.type === "ai_conversation")
      && !references.approvedKnowledgeReleases.has(node.knowledgeReleaseVersion)) {
      issues.push(issue("unapproved_knowledge_reference", "Knowledge references must resolve to an approved release.", node.id));
    }
    if (node.type === "subflow" && !references.approvedFlows.has(node.flowVersion)) {
      issues.push(issue("unapproved_subflow_reference", "Subflow references must resolve to a published flow version.", node.id));
    }
  }
  const reachableEnds = graph.nodes.filter((node) => node.type === "end" && reachableNodes.has(node.id)).map((node) => node.id);
  if (reachableEnds.length === 0) issues.push(issue("reachable_end_missing", "At least one end node must be reachable from start."));

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (nodeId: string) => {
    visiting.add(nodeId);
    for (const edge of adjacency.get(nodeId) ?? []) {
      if (visiting.has(edge.to) && !edge.loopLimit) issues.push(issue("cycle_without_loop_limit", "Cycle edges require an explicit loop limit.", null, edge.id));
      if (!visited.has(edge.to) && !visiting.has(edge.to)) visit(edge.to);
    }
    visiting.delete(nodeId);
    visited.add(nodeId);
  };
  if (startId) visit(startId);

  if (startId) {
    const dom = dominators(startId, graph.nodes, predecessors);
    const consentIds = new Set(graph.nodes.filter((node) => node.type === "registration_consent").map((node) => node.id));
    const protectedTypes = new Set(["ai_conversation", "deterministic_message", "knowledge_scope", "tool_call", "variable_extract", "channel_handoff_request", "subflow"]);
    for (const node of graph.nodes) {
      if (protectedTypes.has(node.type) && ![...(dom.get(node.id) ?? [])].some((id) => consentIds.has(id))) {
        issues.push(issue("consent_bypass", "Customer interaction and action nodes must be dominated by registration and consent.", node.id));
      }
    }
  }

  const report = FlowValidationReportSchema.parse({
    valid: issues.length === 0, issues, nodeCount: graph.nodes.length, edgeCount: graph.edges.length,
    reachableNodeCount: reachableNodes.size, startNodeId: startId, reachableEndNodeIds: reachableEnds.sort(),
  });
  return { graph, report };
}

export function compileFlowGraph(raw: unknown, references: FlowReferenceCatalog): { compiled: CompiledFlow; report: FlowValidationReport; graphChecksum: string } {
  const { graph, report } = validateFlowGraph(raw, references);
  if (!report.valid) throw new FlowValidationError(report);
  const nodes = [...graph.nodes].sort((left, right) => left.id.localeCompare(right.id));
  const edges = [...graph.edges].sort((left, right) => left.from.localeCompare(right.from) || left.priority - right.priority || left.id.localeCompare(right.id));
  const entryNodeId = report.startNodeId!;
  const adjacency = Object.fromEntries(nodes.map((node) => [node.id, edges.filter((edge) => edge.from === node.id).map((edge) => edge.id)]));
  const payload = { builderVersion: "aureum-flow-builder-2026-11-30.v1", graphSchemaVersion: graph.schemaVersion, entryNodeId, nodes, edges, adjacency };
  const compiled = CompiledFlowSchema.parse({ ...payload, checksum: contentChecksum(payload) });
  return { compiled, report, graphChecksum: contentChecksum(graph) };
}
