import { describe, expect, it } from "vitest";
import { roleHasPermission } from "@/lib/studio/contracts";
import { TOOL_REGISTRY, publicToolCatalog, toolByReference, toolReference } from "@/lib/tools/registry";

describe("tool registry", () => {
  it("registers unique immutable version references", () => {
    const references = TOOL_REGISTRY.map(toolReference);
    expect(new Set(references).size).toBe(references.length);
    expect(Object.isFrozen(TOOL_REGISTRY)).toBe(true);
    expect(toolByReference("crm.lookup_contact@1.0.0")?.effect).toBe("read");
  });

  it("requires idempotency for every write tool", () => {
    expect(TOOL_REGISTRY.filter((tool) => tool.effect === "write")).not.toHaveLength(0);
    expect(TOOL_REGISTRY.filter((tool) => tool.effect === "write").every((tool) => tool.idempotency === "required")).toBe(true);
  });

  it("gives every tool bounded execution and output policies", () => {
    for (const tool of TOOL_REGISTRY) {
      expect(tool.timeoutMs).toBeGreaterThanOrEqual(50);
      expect(tool.concurrencyLimit).toBeGreaterThan(0);
      expect(tool.retry.maxAttempts).toBeLessThanOrEqual(4);
      expect(tool.outputAllowlist.every((name) => tool.output.some((field) => field.name === name))).toBe(true);
    }
  });

  it("publishes metadata without any credential value", () => {
    const serialized = JSON.stringify(publicToolCatalog());
    expect(serialized).not.toMatch(/api[_-]?key|bearer|password|token|secretRef/i);
    expect(serialized).toContain("server_reference_required");
  });

  it("separates catalog visibility from execution authority", () => {
    expect(roleHasPermission("auditor", "tools.read")).toBe(true);
    expect(roleHasPermission("auditor", "tools.execute")).toBe(false);
    expect(roleHasPermission("integration_manager", "tools.execute")).toBe(true);
  });
});

