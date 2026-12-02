import { getSession } from "@/lib/auth/session";
import { readInviteInput, teamJson, teamRequestError } from "@/lib/team/http";
import { createTeamInvitation, inviteRolesFor, teamActor } from "@/lib/team/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return teamJson({ error: "Not authenticated." }, 401);
  let input: Awaited<ReturnType<typeof readInviteInput>>;
  try {
    input = await readInviteInput(request);
  } catch (cause) {
    const response = teamRequestError(cause);
    if (response) return response;
    return teamJson({ error: "Team is temporarily unavailable." }, 503);
  }
  try {
    const actor = await teamActor(session.workspaceId, session.userId);
    if (!actor || !inviteRolesFor(actor.role).includes(input.role)) {
      return teamJson({ error: "You cannot invite this role." }, 403);
    }
    const created = await createTeamInvitation(session.workspaceId, session.userId, input.email, input.role);
    if (!created) return teamJson({ error: "This person is already a member or the invitation cannot be renewed." }, 409);
    return teamJson({
      invitation: created.invitation,
      inviteUrl: new URL("/invite/" + created.token, request.url).toString(),
    }, 201);
  } catch (cause) {
    console.error("dashboard_team_invite_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Invitation could not be created." }, 503);
  }
}
