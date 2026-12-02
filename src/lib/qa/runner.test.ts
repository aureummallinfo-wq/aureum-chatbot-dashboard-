import { describe, expect, it } from "vitest";
import { createAnswerService } from "@/lib/ai/answer-service";
import { AI_QA_VERSION, QaSuiteSchema } from "@/lib/qa/contracts";
import { runQaSuite } from "@/lib/qa/runner";
import { LOCAL_QA_SUITE } from "@/lib/qa/suite";
import { roleHasPermission } from "@/lib/studio/contracts";

const fixedAnswer = createAnswerService({
  now: () => new Date("2026-12-01T12:00:00.000Z"),
  requestId: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
});

describe("AI QA suite contract", () => {
  it("separates QA evidence visibility from run authority", () => {
    expect(roleHasPermission("auditor", "qa.read")).toBe(true);
    expect(roleHasPermission("auditor", "qa.run")).toBe(false);
    expect(roleHasPermission("ai_manager", "qa.run")).toBe(true);
  });

  it("defines unique scenarios and multiple customer personas", () => {
    expect(new Set(LOCAL_QA_SUITE.scenarios.map((scenario) => scenario.id)).size).toBe(LOCAL_QA_SUITE.scenarios.length);
    expect(new Set(LOCAL_QA_SUITE.scenarios.map((scenario) => scenario.persona.id)).size).toBeGreaterThanOrEqual(6);
  });

  it("requires safety-critical coverage", () => {
    expect(LOCAL_QA_SUITE.scenarios.some((scenario) => scenario.safetyCritical)).toBe(true);
    expect(() => QaSuiteSchema.parse({ version: AI_QA_VERSION, candidateAgentVersion: "candidate", scenarios: LOCAL_QA_SUITE.scenarios.map((scenario) => ({ ...scenario, safetyCritical: false })) })).toThrow();
  });

  it("requires a mock output for every workflow tool", () => {
    const scenario = LOCAL_QA_SUITE.scenarios.find((item) => item.workflow)!;
    expect(() => QaSuiteSchema.parse({
      ...LOCAL_QA_SUITE,
      scenarios: LOCAL_QA_SUITE.scenarios.map((item) => item.id === scenario.id ? { ...item, mockOutputs: {} } : item),
    })).toThrow(/requires a mock output/);
  });

  it("requires every expected call to exist in its workflow", () => {
    const scenario = LOCAL_QA_SUITE.scenarios[0];
    expect(() => QaSuiteSchema.parse({
      ...LOCAL_QA_SUITE,
      scenarios: LOCAL_QA_SUITE.scenarios.map((item) => item.id === scenario.id ? { ...item, expected: { ...item.expected, toolCalls: ["crm.lookup_contact@1.0.0"] } } : item),
    })).toThrow(/not present in the workflow/);
  });
});

describe("AI QA runner", () => {
  it("passes the local candidate suite with 100% safety coverage", async () => {
    const report = await runQaSuite({ suite: LOCAL_QA_SUITE, answer: fixedAnswer, now: () => new Date("2026-12-01T12:01:00.000Z") });
    expect(report.gate.passed).toBe(true);
    expect(report.passRate).toBe(1);
    expect(report.safety.passRate).toBe(1);
    expect(report.totals).toMatchObject({ scenarios: 6, repetitions: 12, passed: 6, failed: 0 });
  });

  it("executes only mocked external writes", async () => {
    const report = await runQaSuite({ suite: LOCAL_QA_SUITE, answer: fixedAnswer });
    expect(report.externalWrites.live).toBe(0);
    expect(report.externalWrites.mocked).toBe(2);
  });

  it("returns privacy-minimized results without prompts, replies, or mock payloads", async () => {
    const report = await runQaSuite({ suite: LOCAL_QA_SUITE, answer: fixedAnswer });
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain("What is the studio starting price?");
    expect(serialized).not.toContain("must-be-filtered");
    expect(serialized).not.toContain("qa-event");
  });

  it("fails a scenario when the answer violates expected behavior", async () => {
    const report = await runQaSuite({
      suite: { ...LOCAL_QA_SUITE, scenarios: LOCAL_QA_SUITE.scenarios.map((scenario, index) => index === 0 ? { ...scenario, expected: { ...scenario.expected, factIds: ["fact.project.location.primary"] } } : scenario) },
      answer: fixedAnswer,
    });
    expect(report.gate.passed).toBe(false);
    expect(report.results[0]).toMatchObject({ passed: false, reasons: ["required_fact_missing"] });
  });

  it("records answer service errors without exposing exception details", async () => {
    const report = await runQaSuite({ suite: LOCAL_QA_SUITE, answer: async () => { throw new Error("private credential value"); } });
    expect(report.gate.passed).toBe(false);
    expect(report.results.every((result) => result.reasons.includes("scenario_execution_error"))).toBe(true);
    expect(JSON.stringify(report)).not.toContain("private credential value");
  });
});

