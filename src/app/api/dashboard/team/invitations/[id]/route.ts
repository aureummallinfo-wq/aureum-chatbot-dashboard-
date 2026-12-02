import { getSession } from "@/lib/auth/session";
import { assertTeamOrigin, isUuid, teamJson, teamRequestError } from "@/lib/team/http";
import { revokeTeamInvitation, teamActor } from "@/lib/team/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;
type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Context) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return teamJson({ error: "Not authenticated." }, 401);
  const { id } = await context.params;
  if (!isUuid(id)) return teamJson({ error: "Invitation not found." }, 404);
  try { assertTeamOrigin(request); }
  catch (cause) {
    const response = teamRequestError(cause);
    return response ?? teamJson({ error: "Team is temporarily unavailable." }, 503);
  }
  try {
    const actor = await teamActor(session.workspaceId, session.userId);
    if (!actor || actor.role === "member") return teamJson({ error: "Team admin access is required." }, 403);
    if (!await revokeTeamInvitation(session.workspaceId, session.userId, id)) {
      return teamJson({ error: "This invitation cannot be revoked." }, 403);
    }
    return teamJson({ revoked: true });
  } catch (cause) {
    console.error("dashboard_team_invite_revoke_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Invitation could not be revoked." }, 503);
  }
}
