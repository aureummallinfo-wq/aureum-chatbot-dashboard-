import { z } from "zod";
import { FLOW_BUILDER_VERSION } from "@/lib/flows/contracts";
import { getFlowStore } from "@/lib/flows/neon-store";
import { createFlowService } from "@/lib/flows/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ versionId: string }> };
export async function POST(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "flows.approve", getStudioStore());
    const { versionId } = await context.params;
    const version = await createFlowService({ store: getFlowStore() }).approveVersion(actor, z.uuid().parse(versionId));
    return studioResponse({ flowBuilderVersion: FLOW_BUILDER_VERSION, version });
  } catch (error) { return studioErrorResponse(error); }
}
