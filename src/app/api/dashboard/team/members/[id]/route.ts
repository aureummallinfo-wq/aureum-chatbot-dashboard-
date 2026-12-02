import { getSession } from "@/lib/auth/session";
import { assertTeamOrigin, isUuid, readRoleInput, teamJson, teamRequestError } from "@/lib/team/http";
import { changeTeamMemberRole, removeTeamMember, teamActor } from "@/lib/team/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return teamJson({ error: "Not authenticated." }, 401);
  const { id } = await context.params;
  if (!isUuid(id)) return teamJson({ error: "Member not found." }, 404);
  let role: Awaited<ReturnType<typeof readRoleInput>>;
  try { role = await readRoleInput(request); }
  catch (cause) {
    const response = teamRequestError(cause);
    return response ?? teamJson({ error: "Team is temporarily unavailable." }, 503);
  }
  try {
    const actor = await teamActor(session.workspaceId, session.userId);
    if (!actor || actor.role !== "owner") return teamJson({ error: "Owner access is required." }, 403);
    const member = await changeTeamMemberRole(session.workspaceId, session.userId, id, role);
    if (!member) return teamJson({ error: "This member cannot be changed." }, 403);
    return teamJson({ member });
  } catch (cause) {
    console.error("dashboard_team_role_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Role could not be changed." }, 503);
  }
}

export async function DELETE(request: Request, context: Context) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return teamJson({ error: "Not authenticated." }, 401);
  const { id } = await context.params;
  if (!isUuid(id)) return teamJson({ error: "Member not found." }, 404);
  try { assertTeamOrigin(request); }
  catch (cause) {
    const response = teamRequestError(cause);
    return response ?? teamJson({ error: "Team is temporarily unavailable." }, 503);
  }
  try {
    const actor = await teamActor(session.workspaceId, session.userId);
    if (!actor || actor.role === "member") return teamJson({ error: "Team admin access is required." }, 403);
    const removed = await removeTeamMember(session.workspaceId, session.userId, id);
    if (!removed) return teamJson({ error: "This member cannot be removed." }, 403);
    return teamJson({ removed: true });
  } catch (cause) {
    console.error("dashboard_team_remove_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Member could not be removed." }, 503);
  }
}
