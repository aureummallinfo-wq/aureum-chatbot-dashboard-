import { z } from "zod";
import { AGENT_REGISTRY_VERSION } from "@/lib/agents/contracts";
import { getAgentStore } from "@/lib/agents/neon-store";
import { createAgentService } from "@/lib/agents/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ versionId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.approve", getStudioStore());
    const { versionId } = await context.params;
    const version = await createAgentService({ store: getAgentStore() }).approveVersion(actor, z.uuid().parse(versionId));
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, version });
  } catch (error) {
    return studioErrorResponse(error);
  }
}
