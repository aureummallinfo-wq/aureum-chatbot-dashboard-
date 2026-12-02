import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { IncidentUpdateSchema, OPERATIONS_VERSION } from "@/lib/operations/contracts";
import { getOperationsStore } from "@/lib/operations/neon-store";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ incidentId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }

  try {
    const { incidentId } = await context.params;
    const id = z.uuid().parse(incidentId);
    const update = IncidentUpdateSchema.parse(await readJsonRequest(request, { maxBytes: 4_096 }));
    const incident = await getOperationsStore().updateIncident({ id, update, updatedAt: new Date() });
    if (!incident) {
      return NextResponse.json(
        { error: { code: "incident_not_active", message: "The incident was not found or is already resolved." } },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { operationsVersion: OPERATIONS_VERSION, incident },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof HttpRequestGuardError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (error instanceof SyntaxError || error instanceof ZodError) {
      return NextResponse.json(
        { error: { code: "invalid_incident_update", message: "The incident update is invalid." } },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("operations_incident_update_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "incident_update_unavailable", message: "The incident could not be updated." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
