import { describe, expect, it, vi } from "vitest";
import { executeToolWorkflow, ToolWorkflowValidationError, validateToolWorkflow } from "@/lib/tools/orchestrator";
import { TOOL_WORKFLOW_VERSION } from "@/lib/tools/contracts";

function plan(nodes: unknown[]) {
  return { schemaVersion: TOOL_WORKFLOW_VERSION, name: "Website sales workflow", nodes };
}

const contextNode = {
  id: "validate_context", toolRef: "session.validate_context@1.0.0", phase: "pre_session",
  dependsOn: [], input: { channel: "website", language: "English" }, idempotencyKey: null,
};

describe("tool workflow validation", () => {
  it("accepts a phase-ordered dependency graph", () => {
    const result = validateToolWorkflow(plan([
      contextNode,
      { id: "extract_outcome", toolRef: "outcome.extract_structured@1.0.0", phase: "post_session", dependsOn: ["validate_context"], input: { conversation_reference: "conversation-1" }, idempotencyKey: null },
    ]));
    expect(result.nodes).toHaveLength(2);
  });

  it("rejects unknown tools and invalid phase placement", () => {
    expect(() => validateToolWorkflow(plan([{ ...contextNode, toolRef: "crm.missing@1.0.0" }]))).toThrowError(expect.objectContaining({ code: "unknown_tool" }));
    expect(() => validateToolWorkflow(plan([{ ...contextNode, phase: "post_session" }]))).toThrowError(expect.objectContaining({ code: "phase_not_allowed" }));
  });

  it("rejects missing write idempotency", () => {
    expect(() => validateToolWorkflow(plan([{
      id: "sync_lead", toolRef: "crm.create_or_update_lead@1.0.0", phase: "post_session", dependsOn: [],
      input: { outcome: {}, consent_version: "consent-v1" }, idempotencyKey: null,
    }]))).toThrowError(expect.objectContaining({ code: "idempotency_required" }));
  });

  it("rejects cycles and dependencies on later phases", () => {
    expect(() => validateToolWorkflow(plan([
      { ...contextNode, dependsOn: ["lookup"] },
      { id: "lookup", toolRef: "crm.lookup_contact@1.0.0", phase: "pre_session", dependsOn: ["validate_context"], input: { contact_fingerprint: "fingerprint" }, idempotencyKey: null },
    ]))).toThrowError(expect.objectContaining({ code: "cycle_detected" }));
    expect(() => validateToolWorkflow(plan([
      contextNode,
      { id: "extract_outcome", toolRef: "outcome.extract_structured@1.0.0", phase: "post_session", dependsOn: [], input: { conversation_reference: "conversation-1" }, idempotencyKey: null },
      { id: "availability", toolRef: "inventory.request_availability@1.0.0", phase: "in_session", dependsOn: ["extract_outcome"], input: { project_code: "AUREUM" }, idempotencyKey: null },
    ]))).toThrowError(expect.objectContaining({ code: "phase_order_invalid" }));
  });

  it("validates declared input names and types", () => {
    expect(() => validateToolWorkflow(plan([{ ...contextNode, input: { channel: 42, language: "English" } }]))).toThrowError(expect.objectContaining({ code: "input_type_invalid" }));
    expect(() => validateToolWorkflow(plan([{ ...contextNode, input: { channel: "website", language: "English", credential: "no" } }]))).toThrowError(expect.objectContaining({ code: "undeclared_input" }));
  });
});

describe("test workflow execution", () => {
  it("runs independent nodes concurrently and filters undeclared output", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let active = 0;
    let peak = 0;
    const execute = vi.fn(async () => {
      active += 1; peak = Math.max(peak, active); await gate; active -= 1;
      return { valid: true, consent_state: "recorded", credential: "must-not-escape" };
    });
    const running = executeToolWorkflow(plan([
      contextNode,
      { ...contextNode, id: "validate_context_2" },
    ]), { handlers: { "session.validate_context@1.0.0": { mock: true, execute } } });
    await Promise.resolve();
    release();
    const result = await running;
    expect(peak).toBe(2);
    expect(result.status).toBe("succeeded");
    expect(result.receipts[0].output).toEqual({ valid: true, consent_state: "recorded" });
    expect(JSON.stringify(result)).not.toContain("must-not-escape");
  });

  it("blocks an unmocked external write before any node runs", async () => {
    const execute = vi.fn(async () => ({ delivery_state: "queued" }));
    await expect(executeToolWorkflow(plan([{
      id: "sync_lead", toolRef: "crm.create_or_update_lead@1.0.0", phase: "post_session", dependsOn: [],
      input: { outcome: {}, consent_version: "consent-v1" }, idempotencyKey: "conversation-1:lead-sync",
    }]), { handlers: { "crm.create_or_update_lead@1.0.0": { mock: false, execute } } })).rejects.toMatchObject({ code: "unmocked_external_write" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("skips dependent nodes after a failed prerequisite", async () => {
    const result = await executeToolWorkflow(plan([
      contextNode,
      { id: "extract_outcome", toolRef: "outcome.extract_structured@1.0.0", phase: "post_session", dependsOn: ["validate_context"], input: { conversation_reference: "conversation-1" }, idempotencyKey: null },
    ]), { handlers: {
      "session.validate_context@1.0.0": { mock: true, execute: async () => { throw new ToolWorkflowValidationError("not_retryable", "No."); } },
      "outcome.extract_structured@1.0.0": { mock: true, execute: async () => ({ outcome: {}, completeness: 1 }) },
    } });
    expect(result.status).toBe("failed");
    expect(result.receipts.map((receipt) => receipt.status)).toEqual(["failed", "skipped"]);
  });
});

