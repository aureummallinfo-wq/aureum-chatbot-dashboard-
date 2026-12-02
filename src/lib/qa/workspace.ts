import "server-only";

import { createAnswerService } from "@/lib/ai/answer-service";
import { runQaSuite } from "@/lib/qa/runner";
import { LOCAL_QA_SUITE } from "@/lib/qa/suite";

export async function getQaWorkspace() {
  const report = await runQaSuite({ suite: LOCAL_QA_SUITE, answer: createAnswerService() });
  return {
    report,
    personaCount: new Set(LOCAL_QA_SUITE.scenarios.map((scenario) => scenario.persona.id)).size,
    languageCount: new Set(LOCAL_QA_SUITE.scenarios.map((scenario) => scenario.language)).size,
    browserIdentityConfigured: false as const,
    persistentHistoryEnabled: false as const,
    productionCohortsEnabled: false as const,
    activationBlockers: [
      "Connect approved browser identity before saved runs or reviewer actions are enabled.",
      "Persist immutable suite versions, run receipts, and named reviewer decisions.",
      "Attach authenticated staging sessions and version-pinned channel smoke tests.",
      "Add privacy-minimized production cohorts and the approved failure-to-regression workflow.",
    ],
  };
}

