import { z } from "zod";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { AI_STUDIO_VERSION } from "@/lib/studio/contracts";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";
import { createStudioService } from "@/lib/studio/service";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ releaseId: string }> };

export async function POST(request: Request, context: RouteContext) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "releases.publish", store);
    const { releaseId } = await context.params;
    const release = await createStudioService({ store }).publishRelease(actor, z.uuid().parse(releaseId));
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, release });
  } catch (error) {
    return studioErrorResponse(error);
  }
}
