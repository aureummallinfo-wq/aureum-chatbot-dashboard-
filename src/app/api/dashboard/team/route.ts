import { getSession } from "@/lib/auth/session";
import { teamJson } from "@/lib/team/http";
import { listTeam } from "@/lib/team/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET() {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return teamJson({ error: "Not authenticated." }, 401);
  try {
    const team = await listTeam(session.workspaceId, session.userId);
    if (!team) return teamJson({ error: "Workspace access is required." }, 403);
    return teamJson(team);
  } catch (cause) {
    console.error("dashboard_team_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Team is temporarily unavailable." }, 503);
  }
}

