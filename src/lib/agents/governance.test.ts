import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "@/lib/studio/contracts";

const root = process.cwd();
const migration = readFileSync(join(root, "docs/sql/0006-agent-registry-and-versions.sql"), "utf8");
const store = readFileSync(join(root, "src/lib/agents/neon-store.ts"), "utf8");
const sessions = readFileSync(join(root, "src/lib/sessions/neon-store.ts"), "utf8");

describe("Agent Registry governance", () => {
  it("separates writing, approval, and deployment", () => {
    expect(ROLE_PERMISSIONS.content_editor).toContain("agents.write");
    expect(ROLE_PERMISSIONS.content_editor).not.toContain("agents.approve");
    expect(ROLE_PERMISSIONS.release_approver).toContain("agents.approve");
    expect(ROLE_PERMISSIONS.release_approver).not.toContain("agents.deploy");
    expect(ROLE_PERMISSIONS.ai_manager).toContain("agents.deploy");
  });

  it("protects snapshots, approvals, and deployment history", () => {
    expect(migration).toContain("chatbot_agent_version_snapshot_immutable");
    expect(migration).toContain("chatbot_agent_version_approval_immutable");
    expect(migration).toContain("chatbot_agent_deployment_history_immutable");
    expect(migration).not.toMatch(/\b(?:DROP|TRUNCATE)\b/i);
  });

  it("enforces maker-checker approval and history-backed rollback", () => {
    expect(store).toContain("created_by <> $2::uuid");
    expect(store).toContain("SELECT 1 FROM chatbot_agent_deployment_history AS history");
    expect(store).toContain("current.version_id <> target.id");
  });

  it("pins the exact deployed version into new conversations", () => {
    expect(sessions).toContain("agent_snapshot_checksum");
    expect(sessions).toContain("agent_deployment_generation");
    expect(sessions).toContain("input.agent.versionId");
  });
});
