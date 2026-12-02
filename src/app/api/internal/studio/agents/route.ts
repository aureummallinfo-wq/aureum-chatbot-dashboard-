import { readJsonRequest } from "@/lib/http/request-guard";
import { AGENT_REGISTRY_VERSION } from "@/lib/agents/contracts";
import { getAgentStore } from "@/lib/agents/neon-store";
import { createAgentService } from "@/lib/agents/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.read", getStudioStore());
    const agents = await createAgentService({ store: getAgentStore() }).listAgents(actor, studioLimit(request));
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, agents });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.write", getStudioStore());
    const agent = await createAgentService({ store: getAgentStore() }).saveAgent(
      actor,
      await readJsonRequest(request, { maxBytes: 16 * 1024 }),
    );
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, agent }, 201);
  } catch (error) {
    return studioErrorResponse(error);
  }
}
