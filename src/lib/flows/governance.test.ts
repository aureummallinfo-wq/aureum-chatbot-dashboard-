import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "@/lib/studio/contracts";

const migration = readFileSync(join(process.cwd(), "docs/sql/0007-conversation-flow-builder.sql"), "utf8");
describe("flow governance", () => {
  it("separates authoring, approval, and publishing", () => {
    expect(ROLE_PERMISSIONS.content_editor).toContain("flows.write");
    expect(ROLE_PERMISSIONS.content_editor).not.toContain("flows.approve");
    expect(ROLE_PERMISSIONS.release_approver).toContain("flows.approve");
    expect(ROLE_PERMISSIONS.release_approver).not.toContain("flows.publish");
    expect(ROLE_PERMISSIONS.ai_manager).toContain("flows.publish");
  });
  it("keeps compiled snapshots and approvals immutable", () => {
    expect(migration).toContain("chatbot_flow_version_snapshot_immutable");
    expect(migration).toContain("chatbot_flow_version_approval_immutable");
    expect(migration).not.toMatch(/\b(?:DROP|TRUNCATE)\b/i);
  });
});
