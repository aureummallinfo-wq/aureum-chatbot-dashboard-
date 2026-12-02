import goldenCases from "@/knowledge/evaluations/retrieval-golden.json";
import { describe, expect, it } from "vitest";
import { retrieveKnowledge } from "@/lib/retrieval/index";

const releaseDate = new Date("2026-11-26T12:00:00.000Z");

describe("retrieval foundation", () => {
  it.each(goldenCases)("retrieves $id", (testCase) => {
    const result = retrieveKnowledge(testCase.query, { asOf: releaseDate });
    expect(result.disposition).toBe(testCase.expectedDisposition);

    const returnedIds = [
      ...result.trace.factIds,
      ...result.trace.conflictIds,
      ...(result.trace.restrictionId ? [result.trace.restrictionId] : []),
    ];
    if (testCase.expectedId) expect(returnedIds).toContain(testCase.expectedId);
    else expect(returnedIds).toHaveLength(0);
  });

  it("meets the reviewed factual retrieval target", () => {
    const factualCases = goldenCases.filter((testCase) => testCase.expectedDisposition === "facts");
    const hits = factualCases.filter((testCase) =>
      retrieveKnowledge(testCase.query, { asOf: releaseDate }).trace.factIds.includes(testCase.expectedId ?? ""),
    );
    expect(hits.length / factualCases.length).toBeGreaterThanOrEqual(0.95);
  });

  it("removes expired price facts before ranking", () => {
    const result = retrieveKnowledge("studio price", { asOf: new Date("2027-01-02T00:00:00.000Z") });
    expect(result.trace.factIds).not.toContain("fact.price.studio.starting");
  });

  it("does not include an unrelated price when an exact unit intent wins", () => {
    const result = retrieveKnowledge("What is the studio starting price?", { asOf: releaseDate });
    expect(result.trace.factIds).toEqual(["fact.price.studio.starting"]);
  });

  it("creates a stable, non-raw query fingerprint", () => {
    const first = retrieveKnowledge("Where is Aureum?", { asOf: releaseDate });
    const second = retrieveKnowledge("Where is Aureum?", { asOf: releaseDate });
    expect(first.trace.queryFingerprint).toBe(second.trace.queryFingerprint);
    expect(first.trace.queryFingerprint).not.toContain("Where");
  });
});

