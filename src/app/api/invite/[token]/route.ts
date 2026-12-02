import { getInvitationByToken } from "@/lib/team/invitations";
import { teamJson } from "@/lib/team/http";

export const dynamic = "force-dynamic";
export const maxDuration = 10;
type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, context: Context) {
  const { token } = await context.params;
  try {
    const invitation = await getInvitationByToken(token);
    if (!invitation) return teamJson({ error: "Invitation not found." }, 404);
    return teamJson(invitation);
  } catch (cause) {
    console.error("invite_preview_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return teamJson({ error: "Invitation is temporarily unavailable." }, 503);
  }
}
