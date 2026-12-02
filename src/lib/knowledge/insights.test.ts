import { describe, expect, it } from "vitest";
import { buildKnowledgeOverview, KNOWLEDGE_INSIGHTS_VERSION } from "@/lib/knowledge/insights";

const reviewDate = new Date("2026-12-01T12:00:00.000Z");

describe("governed knowledge overview", () => {
  it("summarizes the candidate release without changing its authority", () => {
    const overview = buildKnowledgeOverview(reviewDate);

    expect(overview.contractVersion).toBe(KNOWLEDGE_INSIGHTS_VERSION);
    expect(overview.release).toMatchObject({ id: "aureum-kb-v1", status: "candidate", version: 1 });
    expect(overview.totals).toMatchObject({
      facts: 20,
      activeFacts: 20,
      expiredFacts: 0,
      conflicts: 5,
      topics: 10,
      owners: 6,
      completeLanguageFacts: 20,
      expiringWithin45Days: 6,
    });
  });

  it("reports complete English, Roman Urdu, and Urdu coverage", () => {
    const overview = buildKnowledgeOverview(reviewDate);
    expect(overview.languageCoverage).toEqual({ en: 20, romanUrdu: 20, urdu: 20 });
  });

  it("orders the nearest review deadlines first", () => {
    const overview = buildKnowledgeOverview(reviewDate);
    expect(overview.expiringFacts).toHaveLength(11);
    expect(overview.expiringFacts.slice(0, 6).every((fact) => fact.topic === "Pricing")).toBe(true);
    expect(overview.expiringFacts[0]?.expiresAt).toBe("2026-12-31T23:59:59.000Z");
  });

  it("removes expired facts from the active count", () => {
    const overview = buildKnowledgeOverview(new Date("2027-02-01T00:00:00.000Z"));
    expect(overview.totals.activeFacts).toBe(9);
    expect(overview.totals.expiredFacts).toBe(11);
  });
});
