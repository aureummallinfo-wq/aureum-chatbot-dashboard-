import { describe, expect, it } from "vitest";
import { compileFlowGraph } from "@/lib/flows/compiler";
import { executeFlow, startFlow } from "@/lib/flows/runtime";

describe("compiled flow runtime", () => {
  it("waits for consent and reaches a terminal node", () => {
    const graph = {
      schemaVersion: "aureum-flow-graph.v1" as const,
      nodes: [
        { id: "start", name: "Start", type: "start" as const },
        { id: "consent", name: "Consent", type: "registration_consent" as const, requiredFields: ["first_name" as const, "phone" as const], minimumIdentity: "name_and_phone" as const, consentVersion: "consent.v1" },
        { id: "end", name: "End", type: "end" as const, outcome: "completed" as const },
      ],
      edges: [
        { id: "e_start", from: "start", to: "consent", kind: "always" as const, label: "", priority: 0 },
        { id: "e_end", from: "consent", to: "end", kind: "always" as const, label: "", priority: 0 },
      ],
    };
    const { compiled } = compileFlowGraph(graph, { approvedKnowledgeReleases: new Set(), approvedTools: new Set(), approvedFlows: new Set() });
    const waiting = executeFlow(compiled, startFlow(compiled));
    expect(waiting.action.type).toBe("collect_registration_consent");
    const completed = executeFlow(compiled, waiting.state, { outcome: "success" });
    expect(completed.state.status).toBe("completed");
  });
});
