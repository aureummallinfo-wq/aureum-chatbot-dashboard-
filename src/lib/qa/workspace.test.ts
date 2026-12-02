import { describe, expect, it } from "vitest";
import { getQaWorkspace } from "@/lib/qa/workspace";

describe("AI QA workspace", () => {
  it("keeps persistence and production cohorts activation-gated", async () => {
    const workspace = await getQaWorkspace();
    expect(workspace).toMatchObject({ browserIdentityConfigured: false, persistentHistoryEnabled: false, productionCohortsEnabled: false });
    expect(workspace.activationBlockers).toHaveLength(4);
  });

  it("reports a passing local simulation with no live writes", async () => {
    const workspace = await getQaWorkspace();
    expect(workspace.report.executionMode).toBe("local_simulation");
    expect(workspace.report.externalWrites.live).toBe(0);
    expect(workspace.report.gate.passed).toBe(true);
  });
});

