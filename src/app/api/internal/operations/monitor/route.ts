import { NextResponse } from "next/server";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { runOperationalMonitor } from "@/lib/operations/monitor";
import { getOperationsStore } from "@/lib/operations/neon-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }

  try {
    const result = await runOperationalMonitor({ store: getOperationsStore() });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("operations_monitor_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "operations_monitor_unavailable", message: "The operational monitor could not complete." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
