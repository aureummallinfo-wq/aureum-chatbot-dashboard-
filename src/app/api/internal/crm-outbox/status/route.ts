import { NextResponse } from "next/server";
import { CRM_CLAIM_STALE_MINUTES, CRM_OUTBOX_VERSION } from "@/lib/crm/contracts";
import { getCrmOutboxStore } from "@/lib/crm/neon-store";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }

  try {
    const now = new Date();
    const summary = await getCrmOutboxStore().reconciliation({
      now,
      staleBefore: new Date(now.getTime() - CRM_CLAIM_STALE_MINUTES * 60_000),
    });
    return NextResponse.json(
      { outboxVersion: CRM_OUTBOX_VERSION, summary },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("crm_outbox_status_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "crm_outbox_unavailable", message: "CRM reconciliation is temporarily unavailable." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
