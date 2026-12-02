import { getVoiceReadiness } from "@/lib/voice/readiness";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    await authenticateStudioRequest(request, "voice.read", getStudioStore());
    return studioResponse(getVoiceReadiness());
  } catch (error) {
    return studioErrorResponse(error);
  }
}
