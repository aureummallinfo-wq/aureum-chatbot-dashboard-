import { describe, expect, it } from "vitest";
import { getToolWorkspace } from "@/lib/tools/workspace";

describe("tool workspace", () => {
  it("is test-only and keeps live writes disabled", () => {
    const workspace = getToolWorkspace();
    expect(workspace).toMatchObject({ executionMode: "test", browserIdentityConfigured: false, liveWritesEnabled: false });
    expect(workspace.counts.writes).toBeGreaterThan(0);
    expect(workspace.activationBlockers).not.toHaveLength(0);
  });

  it("covers every orchestration phase", () => {
    const { counts } = getToolWorkspace();
    expect(counts.preSession).toBeGreaterThan(0);
    expect(counts.inSession).toBeGreaterThan(0);
    expect(counts.postSession).toBeGreaterThan(0);
  });

  it("does not expose live secrets or customer data", () => {
    const serialized = JSON.stringify(getToolWorkspace());
    expect(serialized).not.toMatch(/phone|email|bearer|password|api[_-]?key/i);
  });
});

