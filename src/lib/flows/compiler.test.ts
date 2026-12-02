import { describe, expect, it } from "vitest";
import { compileFlowGraph, validateFlowGraph } from "@/lib/flows/compiler";

const references = { approvedKnowledgeReleases: new Set(["aureum-kb-v1"]), approvedTools: new Set<string>(), approvedFlows: new Set<string>() };
const graph = {
  schemaVersion: "aureum-flow-graph.v1" as const,
  nodes: [
    { id: "start", name: "Start", type: "start" as const },
    { id: "consent", name: "Consent", type: "registration_consent" as const, requiredFields: ["first_name" as const, "phone" as const], minimumIdentity: "name_and_phone" as const, consentVersion: "consent.v1" },
    { id: "answer", name: "Answer", type: "ai_conversation" as const, policyGuard: true as const, knowledgeReleaseVersion: "aureum-kb-v1", instructions: "" },
    { id: "end", name: "End", type: "end" as const, outcome: "completed" as const },
  ],
  edges: [
    { id: "e_start", from: "start", to: "consent", kind: "always" as const, label: "", priority: 0 },
    { id: "e_consent", from: "consent", to: "answer", kind: "always" as const, label: "", priority: 0 },
    { id: "e_answer", from: "answer", to: "end", kind: "always" as const, label: "", priority: 0 },
  ],
};

describe("conversation flow compiler", () => {
  it("compiles a safe graph deterministically", () => {
    const left = compileFlowGraph(graph, references);
    const right = compileFlowGraph({ ...graph, nodes: [...graph.nodes].reverse() }, references);
    expect(left.report.valid).toBe(true);
    expect(left.compiled.checksum).toBe(right.compiled.checksum);
  });
  it("rejects consent bypass", () => {
    const unsafe = { ...graph, edges: graph.edges.map((edge) => edge.id === "e_start" ? { ...edge, to: "answer" } : edge) };
    expect(validateFlowGraph(unsafe, references).report.issues.map((item) => item.code)).toContain("consent_bypass");
  });
});
