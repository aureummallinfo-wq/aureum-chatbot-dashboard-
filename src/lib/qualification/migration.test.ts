import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  join(process.cwd(), "docs/sql/0014-lead-qualification.sql"),
  "utf8",
);

describe("lead qualification migration", () => {
  it("resolves committed request replays before mutable feature checks", () => {
    const replay = migration.indexOf("WHERE event.workspace_id = v_session.workspace_id");
    const enabled = migration.indexOf("SELECT COALESCE(\n           (SELECT enabled");
    const predecessor = migration.indexOf("qualification_registration_missing");
    expect(replay).toBeGreaterThan(0);
    expect(replay).toBeLessThan(enabled);
    expect(replay).toBeLessThan(predecessor);
  });

  it("gates sequence two until registration succeeds", () => {
    expect(migration).toContain("outbox.event_type <> 'lead.qualified'");
    expect(migration).toContain("registration.event_type = 'lead.registered'");
    expect(migration).toContain("registration.status = 'succeeded'");
    expect(migration).toContain("crm_registration_dead");
  });

  it("creates one PII-free immutable completion event", () => {
    const envelope = migration.slice(
      migration.indexOf("jsonb_build_object(\n          'contractVersion'"),
      migration.indexOf("v_outbox_status, 0, p_now"),
    );
    expect(migration).toContain("'sequence', 2");
    expect(migration).toContain("'website:lead-qualified:'");
    expect(migration).toContain("'completedAt', p_now");
    expect(envelope).not.toMatch(/'name'\s*,|'phone'\s*,|'email'\s*,/);
  });

  it("provides bounded post-delivery payload redaction", () => {
    expect(migration).toContain("chatbot_redact_succeeded_crm_outbox");
    expect(migration).toContain("status = 'succeeded'");
    expect(migration).toContain("LIMIT LEAST(GREATEST(p_limit, 1), 500)");
    expect(migration).toContain("'redacted', TRUE");
  });
});
