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
    const url = new URL(request.url);
    const comparison = await createAgentService({ store: getAgentStore() }).compareVersions(
      actor, url.searchParams.get("left") ?? "", url.searchParams.get("right") ?? "",
    );
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, comparison });
  } catch (error) {
    return studioErrorResponse(error);
  }
}
