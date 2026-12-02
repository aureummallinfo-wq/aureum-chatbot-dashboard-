import { readJsonRequest } from "@/lib/http/request-guard";
import { FLOW_BUILDER_VERSION } from "@/lib/flows/contracts";
import { getFlowStore } from "@/lib/flows/neon-store";
import { createFlowService } from "@/lib/flows/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "flows.read", getStudioStore());
    const flows = await createFlowService({ store: getFlowStore() }).listFlows(actor, studioLimit(request));
    return studioResponse({ flowBuilderVersion: FLOW_BUILDER_VERSION, flows });
  } catch (error) { return studioErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "flows.write", getStudioStore());
    const flow = await createFlowService({ store: getFlowStore() }).saveFlow(actor, await readJsonRequest(request, { maxBytes: 16 * 1024 }));
    return studioResponse({ flowBuilderVersion: FLOW_BUILDER_VERSION, flow }, 201);
  } catch (error) { return studioErrorResponse(error); }
}
