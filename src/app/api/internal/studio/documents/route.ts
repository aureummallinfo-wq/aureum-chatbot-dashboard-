import { readJsonRequest } from "@/lib/http/request-guard";
import { AI_STUDIO_VERSION } from "@/lib/studio/contracts";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioLimit, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";
import { createStudioService } from "@/lib/studio/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "documents.read", store);
    const documents = await createStudioService({ store }).listDocuments(actor, studioLimit(request));
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, documents });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const store = getStudioStore();
  try {
    const actor = await authenticateStudioRequest(request, "documents.write", store);
    const document = await createStudioService({ store }).saveDocument(
      actor,
      await readJsonRequest(request, { maxBytes: 64 * 1024 }),
    );
    return studioResponse({ studioVersion: AI_STUDIO_VERSION, document }, 201);
  } catch (error) {
    return studioErrorResponse(error);
  }
}
