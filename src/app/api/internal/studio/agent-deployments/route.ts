import { readJsonRequest } from "@/lib/http/request-guard";
import { AGENT_REGISTRY_VERSION } from "@/lib/agents/contracts";
import { getAgentStore } from "@/lib/agents/neon-store";
import { createAgentService } from "@/lib/agents/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.read", getStudioStore());
    const deployments = await createAgentService({ store: getAgentStore() }).listDeployments(actor);
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, deployments });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.deploy", getStudioStore());
    const deployment = await createAgentService({ store: getAgentStore() }).rollbackDeployment(
      actor, await readJsonRequest(request, { maxBytes: 8 * 1024 }),
    );
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, deployment });
  } catch (error) {
    return studioErrorResponse(error);
  }
}
