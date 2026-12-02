import { readJsonRequest } from "@/lib/http/request-guard";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { AI_STUDIO_VERSION } from "@/lib/studio/contracts";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";
import { createStudioService } from "@/lib/studio/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "releases.read", store);
    const releases = await createStudioService({ store }).listReleases(actor, studioLimit(request));
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, releases });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "releases.create", store);
    const release = await createStudioService({ store }).createRelease(
      actor,
      await readJsonRequest(request, { maxBytes: 8 * 1024 }),
    );
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, release }, 201);
  } catch (error) {
    return studioErrorResponse(error);
  }
}
