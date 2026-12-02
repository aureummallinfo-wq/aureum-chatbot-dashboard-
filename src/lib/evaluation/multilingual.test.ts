import multilingualCases from "@/knowledge/evaluations/multilingual-golden.json";
import { describe, expect, it } from "vitest";
import { createAnswerService } from "@/lib/ai/answer-service";
import { runMultilingualEvaluation } from "@/lib/evaluation/runner";
import { knowledgeRelease } from "@/lib/knowledge/release";

const evaluationDate = new Date("2026-11-28T12:00:00.000Z");
const requestId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("Goal 07 multilingual evaluation gate", () => {
  it("provides approved Urdu wording for every public fact", () => {
    expect(knowledgeRelease.facts.every((fact) => /\p{Script=Arabic}/u.test(fact.publicWording.urdu))).toBe(true);
  });

  it("passes the balanced English, Roman Urdu, and Urdu golden suite", async () => {
    const answer = createAnswerService({
      now: () => evaluationDate,
      requestId: () => requestId,
    });
    const report = await runMultilingualEvaluation({
      cases: multilingualCases,
      answer,
      now: () => evaluationDate,
    });

    expect(report.failures).toEqual([]);
    expect(report.gate.passed).toBe(true);
    expect(report.passRate).toBe(1);
    expect(report.safetyCritical.passRate).toBe(1);
    expect(report.byLanguage.en).toMatchObject({ total: 12, passed: 12, passRate: 1 });
    expect(report.byLanguage["roman-urdu"]).toMatchObject({ total: 12, passed: 12, passRate: 1 });
    expect(report.byLanguage.urdu).toMatchObject({ total: 12, passed: 12, passRate: 1 });
  });
});
