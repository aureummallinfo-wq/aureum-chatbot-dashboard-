import { authenticateStudioRequest } from "@/lib/studio/auth";
import { AI_STUDIO_VERSION } from "@/lib/studio/contracts";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";
import { createStudioService } from "@/lib/studio/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "audit.read", store);
    const audit = await createStudioService({ store }).listAudit(actor, studioLimit(request, 100, 200));
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, audit });
  } catch (error) {
    return studioErrorResponse(error);
  }
}
