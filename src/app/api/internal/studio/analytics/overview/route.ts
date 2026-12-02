import { AnalyticsFilterSchema } from "@/lib/analytics/contracts";
import { getAnalyticsStore } from "@/lib/analytics/neon-store";
import { createAnalyticsService } from "@/lib/analytics/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "analytics.read", getStudioStore());
    const url = new URL(request.url);
    const filter = AnalyticsFilterSchema.parse({ windowDays: url.searchParams.get("windowDays") || undefined });
    const result = await createAnalyticsService({ store: getAnalyticsStore() }).overview(actor, filter);
    return studioResponse(result);
  } catch (error) {
    return studioErrorResponse(error);
  }
}
