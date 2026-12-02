import "server-only";

import { publicToolCatalog } from "@/lib/tools/registry";

export function getToolWorkspace() {
  const catalog = publicToolCatalog();
  return {
    ...catalog,
    executionMode: "test" as const,
    browserIdentityConfigured: false as const,
    liveWritesEnabled: false as const,
    counts: {
      total: catalog.tools.length,
      reads: catalog.tools.filter((tool) => tool.effect === "read").length,
      writes: catalog.tools.filter((tool) => tool.effect === "write").length,
      integrationRequired: catalog.tools.filter((tool) => tool.activation === "integration_required").length,
      preSession: catalog.tools.filter((tool) => tool.allowedPhases.includes("pre_session")).length,
      inSession: catalog.tools.filter((tool) => tool.allowedPhases.includes("in_session")).length,
      postSession: catalog.tools.filter((tool) => tool.allowedPhases.includes("post_session")).length,
    },
    activationBlockers: [
      "Connect approved browser identity for named staff access.",
      "Approve server-side integration secret references and least-privilege permissions.",
      "Verify CRM, inventory, sales, and analytics adapters in non-production.",
      "Record maker-checker approval and end-to-end idempotency evidence.",
    ],
  };
}

