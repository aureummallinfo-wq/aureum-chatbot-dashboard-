import { z } from "zod";
import { AGENT_REGISTRY_VERSION } from "@/lib/agents/contracts";
import { getAgentStore } from "@/lib/agents/neon-store";
import { createAgentService } from "@/lib/agents/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ agentId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.write", getStudioStore());
    const { agentId } = await context.params;
    const agent = await createAgentService({ store: getAgentStore() }).retireAgent(actor, z.uuid().parse(agentId));
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, agent });
  } catch (error) {
    return studioErrorResponse(error);
  }
}
