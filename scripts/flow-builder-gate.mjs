import { readFileSync } from "node:fs";
import { compileFlowGraph, validateFlowGraph } from "../src/lib/flows/compiler.ts";
import { executeFlow, startFlow } from "../src/lib/flows/runtime.ts";

const references = { approvedKnowledgeReleases: new Set(["aureum-kb-v1"]), approvedTools: new Set(), approvedFlows: new Set() };
const graph = {
  schemaVersion: "aureum-flow-graph.v1",
  nodes: [
    { id: "start", name: "Start", type: "start" },
    { id: "consent", name: "Registration and consent", type: "registration_consent", requiredFields: ["first_name", "phone", "interest"], minimumIdentity: "name_and_phone", consentVersion: "aureum-chat-consent.v1" },
    { id: "interest_route", name: "Interest route", type: "condition" },
    { id: "answer", name: "Grounded answer", type: "ai_conversation", policyGuard: true, knowledgeReleaseVersion: "aureum-kb-v1", instructions: "Answer only from approved project facts." },
    { id: "fallback_message", name: "Safe fallback", type: "deterministic_message", policyGuard: true, messages: { en: "A sales specialist can follow up.", romanUrdu: "Sales specialist follow up kar sakta hai.", urdu: "سیلز اسپیشلسٹ آپ سے رابطہ کر سکتا ہے۔" } },
    { id: "end", name: "Complete", type: "end", outcome: "completed" },
  ],
  edges: [
    { id: "start_consent", from: "start", to: "consent", kind: "always", priority: 0, label: "" },
    { id: "consent_route", from: "consent", to: "interest_route", kind: "always", priority: 0, label: "" },
    { id: "route_match", from: "interest_route", to: "answer", kind: "match", priority: 0, label: "known", predicate: { variable: "interest", operator: "exists", value: null } },
    { id: "route_fallback", from: "interest_route", to: "fallback_message", kind: "fallback", priority: 100, label: "fallback" },
    { id: "answer_end", from: "answer", to: "end", kind: "always", priority: 0, label: "" },
    { id: "message_end", from: "fallback_message", to: "end", kind: "always", priority: 0, label: "" },
  ],
};

const first = compileFlowGraph(graph, references);
const second = compileFlowGraph({ ...graph, nodes: [...graph.nodes].reverse(), edges: [...graph.edges].reverse() }, references);
const aureumTemplate = compileFlowGraph(JSON.parse(readFileSync("src/flows/templates/aureum-website-concierge-v1.json", "utf8")), references);
const codes = (candidate) => validateFlowGraph(candidate, references).report.issues.map((item) => item.code);
const noFallback = { ...graph, edges: graph.edges.filter((edge) => edge.id !== "route_fallback") };
const consentBypass = { ...graph, edges: graph.edges.map((edge) => edge.id === "start_consent" ? { ...edge, to: "answer" } : edge) };
const unapprovedKnowledge = { ...graph, nodes: graph.nodes.map((node) => node.id === "answer" ? { ...node, knowledgeReleaseVersion: "unknown-kb.v1" } : node) };
const unapprovedSubflow = { ...graph, nodes: graph.nodes.map((node) => node.id === "answer"
  ? { id: "answer", name: "Nested flow", type: "subflow", flowVersion: "unknown-flow.v1", maxDepth: 2 }
  : node) };
const cycleWithoutLimit = { ...graph, edges: graph.edges.map((edge) => edge.id === "answer_end" ? { ...edge, to: "interest_route" } : edge) };

let state = startFlow(first.compiled);
const registration = executeFlow(first.compiled, state);
state = registration.state;
const message = executeFlow(first.compiled, state, { outcome: "success", variables: {} });
state = message.state;
const completed = executeFlow(first.compiled, state, { outcome: "success" });

const migration = readFileSync("docs/sql/0007-conversation-flow-builder.sql", "utf8");
const agentStore = readFileSync("src/lib/agents/neon-store.ts", "utf8");
const checks = {
  validGraphCompiles: first.report.valid,
  deterministicChecksum: first.compiled.checksum === second.compiled.checksum,
  oneReachableEnd: first.report.reachableEndNodeIds.length === 1,
  aureumWebsiteTemplateValid: aureumTemplate.report.valid && aureumTemplate.report.nodeCount === 7,
  missingFallbackRejected: codes(noFallback).includes("condition_fallback_count"),
  consentBypassRejected: codes(consentBypass).includes("consent_bypass"),
  unapprovedKnowledgeRejected: codes(unapprovedKnowledge).includes("unapproved_knowledge_reference"),
  unapprovedSubflowRejected: codes(unapprovedSubflow).includes("unapproved_subflow_reference"),
  unboundedCycleRejected: codes(cycleWithoutLimit).includes("cycle_without_loop_limit"),
  runtimeRequestsRegistration: registration.action.type === "collect_registration_consent",
  runtimeUsesSafeFallback: message.action.type === "send_deterministic_message",
  runtimeReachesEnd: completed.state.status === "completed" && completed.action.type === "complete",
  immutableSnapshotTrigger: migration.includes("chatbot_flow_version_snapshot_immutable"),
  makerCheckerConstraint: migration.includes("approved_by IS NULL OR approved_by <> created_by"),
  agentRequiresPublishedFlow: agentStore.includes("flow_version.status = 'published'"),
  noDestructiveMigration: !/\b(?:DROP|TRUNCATE)\b/i.test(migration),
};
const gatePassed = Object.values(checks).every(Boolean);
console.log(JSON.stringify({
  suite: "aureum-flow-builder-local-gate-2026-11-30.v1",
  flowBuilderVersion: "aureum-flow-builder-2026-11-30.v1",
  graph: { nodes: first.report.nodeCount, edges: first.report.edgeCount, checksum: first.compiled.checksum },
  checks,
  runtimeTrace: completed.state.trace,
  gatePassed,
}, null, 2));
process.exitCode = gatePassed ? 0 : 1;
