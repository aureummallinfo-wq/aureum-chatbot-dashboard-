import { z } from "zod";
import { readJsonRequest } from "@/lib/http/request-guard";
import { AGENT_REGISTRY_VERSION } from "@/lib/agents/contracts";
import { getAgentStore } from "@/lib/agents/neon-store";
import { createAgentService } from "@/lib/agents/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;
type RouteContext = { params: Promise<{ agentId: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.read", getStudioStore());
    const { agentId } = await context.params;
    const versions = await createAgentService({ store: getAgentStore() }).listVersions(
      actor, z.uuid().parse(agentId), studioLimit(request),
    );
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, agentId, versions });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const actor = await authenticateStudioRequest(request, "agents.write", getStudioStore());
    const { agentId } = await context.params;
    const version = await createAgentService({ store: getAgentStore() }).createVersion(
      actor, z.uuid().parse(agentId), await readJsonRequest(request, { maxBytes: 32 * 1024 }),
    );
    return studioResponse({ agentRegistryVersion: AGENT_REGISTRY_VERSION, version }, 201);
  } catch (error) {
    return studioErrorResponse(error);
  }
}
