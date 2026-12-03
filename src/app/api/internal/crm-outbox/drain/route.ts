import { NextResponse } from "next/server";
import { crmDeliveryClientFromEnvironment } from "@/lib/crm/delivery";
import { getCrmOutboxStore } from "@/lib/crm/neon-store";
import { createCrmOutboxWorker } from "@/lib/crm/worker";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { withOperationalEvent } from "@/lib/operations/observer";
import { RELIABILITY_LIMITS } from "@/lib/reliability/contracts";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

async function drainGet(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }

  if (process.env.CHATBOT_CRM_DELIVERY_ENABLED !== "true") {
    return NextResponse.json(
      { error: { code: "crm_delivery_disabled", message: "CRM synchronization is not enabled." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const drain = createCrmOutboxWorker({
      store: getCrmOutboxStore(),
      delivery: crmDeliveryClientFromEnvironment(),
      batchSize: RELIABILITY_LIMITS.crmWorkerBatchSize,
      concurrency: RELIABILITY_LIMITS.crmWorkerConcurrency,
    });
    return NextResponse.json(await drain(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("crm_outbox_drain_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "crm_outbox_unavailable", message: "CRM synchronization is temporarily unavailable." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export function GET(request: Request) {
  return withOperationalEvent({
    operation: "crm.outbox.drain",
    method: "GET",
    handler: () => drainGet(request),
  });
}
