import { z } from "zod";
import { readJsonRequest } from "@/lib/http/request-guard";
import { FLOW_BUILDER_VERSION } from "@/lib/flows/contracts";
import { getFlowStore } from "@/lib/flows/neon-store";
import { createFlowService } from "@/lib/flows/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;
type RouteContext = { params: Promise<{ flowId: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "flows.read", getStudioStore());
    const { flowId } = await context.params;
    const versions = await createFlowService({ store: getFlowStore() }).listVersions(actor, z.uuid().parse(flowId), studioLimit(request));
    return studioResponse({ flowBuilderVersion: FLOW_BUILDER_VERSION, flowId, versions });
  } catch (error) { return studioErrorResponse(error); }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "flows.write", getStudioStore());
    const { flowId } = await context.params;
    const version = await createFlowService({ store: getFlowStore() }).createVersion(
      actor, z.uuid().parse(flowId), await readJsonRequest(request, { maxBytes: 256 * 1024 }),
    );
    return studioResponse({ flowBuilderVersion: FLOW_BUILDER_VERSION, version }, 201);
  } catch (error) { return studioErrorResponse(error); }
}
