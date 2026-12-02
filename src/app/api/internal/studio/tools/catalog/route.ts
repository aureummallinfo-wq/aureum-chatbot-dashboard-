import { getToolWorkspace } from "@/lib/tools/workspace";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    await authenticateStudioRequest(request, "tools.read", getStudioStore());
    return studioResponse(getToolWorkspace());
  } catch (error) {
    return studioErrorResponse(error);
  }
}

