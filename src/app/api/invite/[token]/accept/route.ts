import { getIdentitySession, createSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { acceptInvitationForExistingUser } from "@/lib/team/invitations";
import { assertTeamOrigin, teamJson, teamRequestError } from "@/lib/team/http";

export const dynamic = "force-dynamic";
export const maxDuration = 10;
type Context = { params: Promise<{ token: string }> };

export async function POST(request: Request, context: Context) {
  const identity = await getIdentitySession();
  if (!identity?.userId) return teamJson({ error: "Sign in with the invited email to accept." }, 401);
  try { assertTeamOrigin(request); }
  catch (cause) {
    const response = teamRequestError(cause);
    return response ?? teamJson({ error: "Invitation is temporarily unavailable." }, 503);
  }
  const { token } = await context.params;
  try {
    const rows = await getSqlExecutor().query(
      "SELECT email FROM chatbot_users WHERE id = $1 LIMIT 1",
      [identity.userId],
    ) as Array<{ email: string }>;
    if (!rows[0]) return teamJson({ error: "Account not found." }, 401);
    const result = await acceptInvitationForExistingUser(token, identity.userId, rows[0].email);
    if (!result.ok) {
      if (result.reason === "email_mismatch") return teamJson({ error: "Sign in with the invited email." }, 403);
      if (result.reason === "expired" || result.reason === "revoked" || result.reason === "accepted") {
        return teamJson({ error: "This invitation is no longer available." }, 410);
      }
      if (result.reason === "already_member") return teamJson({ error: "You already belong to this workspace." }, 409);
      return teamJson({ error: "Invitation not found." }, 404);
    }
    await createSession(result.userId, result.role, result.workspaceId);
    return teamJson({ workspaceId: result.workspaceId });
  } catch (cause) {
    console.error("invite_accept_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Invitation could not be accepted." }, 503);
  }
}
