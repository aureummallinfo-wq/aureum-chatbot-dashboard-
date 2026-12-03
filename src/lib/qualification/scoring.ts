import type {
  QualificationProfile,
  QualificationStage,
} from "@/lib/qualification/contracts";

const INTENT_POINTS: Record<QualificationProfile["intent"], number> = {
  residential: 25, commercial: 25, investment: 25, site_visit: 35, general: 5,
};
const TIMELINE_POINTS: Record<QualificationProfile["timeline"], number> = {
  now_3m: 30, "3_6m": 20, "6_12m": 10, exploring: 0,
};

export type QualificationScore = {
  total: number;
  factors: {
    intent: number;
    budgetBand: number;
    timeline: number;
    contactPreference: number;
  };
};

export function scoreQualification(profile: QualificationProfile): QualificationScore {
  const factors = {
    intent: INTENT_POINTS[profile.intent],
    budgetBand: profile.budgetBand === "undisclosed" ? 0 : 25,
    timeline: TIMELINE_POINTS[profile.timeline],
    contactPreference: 10,
  };
  return {
    factors,
    total: Math.min(100, Object.values(factors).reduce((sum, value) => sum + value, 0)),
  };
}

export function qualificationStage(
  score: number,
  salesReadyThreshold: number,
): QualificationStage {
  if (!Number.isInteger(score) || score < 0 || score > 100) {
    throw new RangeError("Qualification score must be an integer from 0 through 100.");
  }
  if (!Number.isInteger(salesReadyThreshold)
    || salesReadyThreshold < 60
    || salesReadyThreshold > 90) {
    throw new RangeError("Sales-ready threshold must be an integer from 60 through 90.");
  }
  if (score < 25) return "new";
  if (score < 50) return "engaged";
  if (score >= salesReadyThreshold) return "sales_ready";
  return "qualified";
}
