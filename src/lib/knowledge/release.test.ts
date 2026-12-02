import { describe, expect, it } from "vitest";
import { activePublicFacts, conflictsForTopic, knowledgeRelease, publicFactById, searchPublicFacts } from "@/lib/knowledge/release";

const releaseDate = new Date("2026-11-26T12:00:00.000Z");

describe("Goal 01 customer-safe knowledge release", () => {
  it("validates the immutable candidate release and unique fact IDs", () => {
    expect(knowledgeRelease.id).toBe("aureum-kb-v1");
    const ids = knowledgeRelease.facts.map((fact) => fact.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("publishes only approved, effective, non-expired facts", () => {
    const facts = activePublicFacts(releaseDate);
    expect(facts.length).toBeGreaterThan(10);
    expect(facts.every((fact) => fact.state === "approved")).toBe(true);
    expect(facts.every((fact) => fact.sourceRefs.length > 0)).toBe(true);
  });

  it("keeps public price facts qualified as starting prices with expiry", () => {
    const priceFacts = activePublicFacts(releaseDate).filter((fact) => fact.topic === "pricing");
    expect(priceFacts).toHaveLength(6);
    for (const fact of priceFacts) {
      expect(fact.publicWording.en.toLowerCase()).toContain("start");
      expect(fact.expiresAt).toBeTruthy();
      expect(fact.qualifiers.join(" ").toLowerCase()).toContain("not a final quotation");
    }
  });

  it("removes expired price facts automatically", () => {
    expect(publicFactById("fact.price.studio.starting", new Date("2027-01-01T00:00:00.000Z"))).toBeNull();
  });

  it("keeps disputed totals and hotel scope outside normal public facts", () => {
    const publicText = activePublicFacts(releaseDate).map((fact) => fact.publicWording.en).join(" ");
    expect(publicText).not.toContain("253 apartments");
    expect(publicText).not.toContain("49 offices");
    expect(publicText).not.toContain("luxury hotel");
    expect(knowledgeRelease.conflicts.some((conflict) => conflict.id === "conflict.scope.hotel")).toBe(true);
  });

  it("restricts unsupported LDA and separate NOC claims", () => {
    const legalConflicts = conflictsForTopic("approvals");
    expect(legalConflicts.some((conflict) => conflict.id === "conflict.legal.lda-noc")).toBe(true);
    expect(publicFactById("fact.approval.tma", releaseDate)?.publicWording.en).toContain("TMA approved");
  });

  it("retrieves approved English and Roman Urdu wording with fact IDs", () => {
    expect(searchPublicFacts("studio starting price", releaseDate)[0]?.fact.id).toBe("fact.price.studio.starting");
    expect(searchPublicFacts("sales office Friday band", releaseDate)[0]?.fact.id).toBe("fact.sales.hours");
  });
});

