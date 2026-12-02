import { NextResponse } from "next/server";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { OPERATIONS_WINDOW_MINUTES } from "@/lib/operations/contracts";
import { getOperationsStore } from "@/lib/operations/neon-store";
import { buildOperationalReview, evaluateOperationalAlerts } from "@/lib/operations/monitor";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }

  try {
    const now = new Date();
    const snapshot = await getOperationsStore().snapshot({
      now,
      windowMinutes: OPERATIONS_WINDOW_MINUTES,
      staleTurnBefore: new Date(now.getTime() - 2 * 60_000),
    });
    const alerts = evaluateOperationalAlerts(snapshot);
    return NextResponse.json(buildOperationalReview(snapshot, alerts), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("operations_status_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "operations_status_unavailable", message: "Operational status is temporarily unavailable." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
