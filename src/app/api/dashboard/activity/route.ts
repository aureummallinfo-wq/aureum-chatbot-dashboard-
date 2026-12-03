import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { ActivityInputError, parseActivityFilters } from "@/lib/activity/input";
import { listWorkspaceActivity } from "@/lib/activity/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

function activityJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) {
    return activityJson({ error: "Not authenticated." }, 401);
  }
  let filters;
  try {
    filters = parseActivityFilters(new URL(request.url).searchParams);
  } catch (cause) {
    if (cause instanceof ActivityInputError) return activityJson({ error: cause.message }, 400);
    return activityJson({ error: "Invalid activity filters." }, 400);
  }
  try {
    const result = await listWorkspaceActivity(session.workspaceId, session.userId, filters);
    if (!result) return activityJson({ error: "Workspace activity requires an owner or admin." }, 403);
    return activityJson(result);
  } catch (cause) {
    console.error("dashboard_activity_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return activityJson({ error: "Workspace activity is temporarily unavailable." }, 503);
  }
}
