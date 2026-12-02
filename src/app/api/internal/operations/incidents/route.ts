import { NextResponse } from "next/server";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { IncidentStatusSchema, OPERATIONS_VERSION } from "@/lib/operations/contracts";
import { getOperationsStore } from "@/lib/operations/neon-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const requestedStatus = url.searchParams.get("status") ?? "active";
    const status = requestedStatus === "active" || requestedStatus === "all"
      ? requestedStatus
      : IncidentStatusSchema.parse(requestedStatus);
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 100 ? rawLimit : 50;
    const incidents = await getOperationsStore().listIncidents({ status, limit });
    return NextResponse.json(
      { operationsVersion: OPERATIONS_VERSION, incidents },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("operations_incidents_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "incidents_unavailable", message: "Incident records are temporarily unavailable." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
