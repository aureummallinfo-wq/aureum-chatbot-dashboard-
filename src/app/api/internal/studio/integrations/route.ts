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
    const actor = await authenticateStudioRequest(request, "integrations.read", store);
    const integrations = await createStudioService({ store }).listIntegrations(actor, studioLimit(request));
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, integrations });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "integrations.write", store);
    const integration = await createStudioService({ store }).saveIntegration(
      actor,
      await readJsonRequest(request, { maxBytes: 24 * 1024 }),
    );
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, integration }, 201);
  } catch (error) {
    return studioErrorResponse(error);
  }
}
