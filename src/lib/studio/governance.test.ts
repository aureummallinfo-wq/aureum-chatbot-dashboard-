import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS, STUDIO_ROLES } from "@/lib/studio/contracts";

const root = process.cwd();
const migration = readFileSync(join(root, "docs/sql/0005-ai-studio-governance.sql"), "utf8");
const store = readFileSync(join(root, "src/lib/studio/neon-store.ts"), "utf8");
const bootstrap = readFileSync(join(root, "scripts/bootstrap-studio-admin.mjs"), "utf8");
const studioPage = readFileSync(join(root, "src/app/studio/page.tsx"), "utf8");

describe("AI Studio static governance controls", () => {
  it("defines six least-privilege roles without giving editors approval", () => {
    expect(STUDIO_ROLES).toHaveLength(6);
    expect(ROLE_PERMISSIONS.content_editor).toContain("releases.create");
    expect(ROLE_PERMISSIONS.content_editor).not.toContain("releases.approve");
    expect(ROLE_PERMISSIONS.release_approver).toContain("releases.approve");
    expect(ROLE_PERMISSIONS.release_approver).not.toContain("releases.publish");
  });

  it("enforces maker-checker approval and immutable governance records", () => {
    expect(migration).toContain("approved_by IS NULL OR approved_by <> created_by");
    expect(store).toContain("created_by <> $2::uuid");
    expect(migration).toContain("chatbot_studio_revision_immutable");
    expect(migration).toContain("chatbot_studio_approval_immutable");
    expect(migration).toContain("chatbot_studio_audit_immutable");
    expect(migration).not.toMatch(/\b(?:DROP|TRUNCATE)\b/i);
  });

  it("keeps integration credentials out of the governance schema", () => {
    expect(migration).toContain("secret_ref TEXT");
    expect(migration).not.toMatch(/secret_(?:value|ciphertext)|access_token|refresh_token/i);
    expect(store).toContain("'secretRef', secret_ref");
  });

  it("requires explicit first-administrator confirmation and short-lived API access", () => {
    expect(bootstrap).toContain("--confirm-first-studio-admin");
    expect(bootstrap).toContain("30 * 24 * 60 * 60_000");
    expect(bootstrap).toContain("displayed once");
  });

  it("does not accept or persist API credentials in the browser shell", () => {
    expect(studioPage).not.toMatch(/<input|localStorage|sessionStorage|aureum_admin_/);
    expect(studioPage).toContain("must never be pasted into this page");
  });
});
