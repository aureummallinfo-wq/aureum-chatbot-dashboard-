import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LEAD_QUALIFICATION_RULE_VERSION,
  QualificationProfileSchema,
  QualificationStageSchema,
} from "./contracts";
import { qualificationStage, scoreQualification } from "./scoring";

describe("lead qualification scoring v1", () => {
  it("matches the shared dashboard/CRM conformance fixtures", () => {
    const fixture = JSON.parse(readFileSync(
      join(process.cwd(), "contracts/chatbot-lead-score-fixtures.v1.json"),
      "utf8",
    )) as {
      version: string;
      cases: Array<{
        name: string;
        profile: unknown;
        salesReadyThreshold: number;
        score: number;
        stage: unknown;
      }>;
    };
    expect(fixture.version).toBe(LEAD_QUALIFICATION_RULE_VERSION);
    for (const testCase of fixture.cases) {
      const profile = QualificationProfileSchema.parse(testCase.profile);
      const expectedStage = QualificationStageSchema.parse(testCase.stage);
      const score = scoreQualification(profile).total;
      expect(score, testCase.name).toBe(testCase.score);
      expect(
        qualificationStage(score, testCase.salesReadyThreshold),
        testCase.name,
      ).toBe(expectedStage);
    }
  });

  it("scores only the fixed enum profile and caps at 100", () => {
    expect(scoreQualification({
      intent: "site_visit",
      budgetBand: "50m_plus",
      timeline: "now_3m",
      contactPreference: "whatsapp",
      preferredLanguage: "ur-Latn",
    })).toEqual({
      total: 100,
      factors: { intent: 35, budgetBand: 25, timeline: 30, contactPreference: 10 },
    });
    expect(scoreQualification({
      intent: "general",
      budgetBand: "undisclosed",
      timeline: "exploring",
      contactPreference: "phone",
      preferredLanguage: "en",
    }).total).toBe(15);
  });

  it("uses the snapshotted threshold only after the fixed lower bands", () => {
    expect(qualificationStage(24, 75)).toBe("new");
    expect(qualificationStage(25, 75)).toBe("engaged");
    expect(qualificationStage(50, 75)).toBe("qualified");
    expect(qualificationStage(74, 75)).toBe("qualified");
    expect(qualificationStage(75, 75)).toBe("sales_ready");
    expect(qualificationStage(70, 70)).toBe("sales_ready");
  });

  it("rejects values outside the versioned rule", () => {
    expect(() => qualificationStage(101, 75)).toThrow(RangeError);
    expect(() => qualificationStage(60, 59)).toThrow(RangeError);
  });
});
