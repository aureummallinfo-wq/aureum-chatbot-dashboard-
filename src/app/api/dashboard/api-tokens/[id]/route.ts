import { getSession } from "@/lib/auth/session";
import { assertTokenOrigin, isTokenId, tokenJson, tokenRequestError } from "@/lib/workspace-tokens/http";
import { revokeWorkspaceApiToken } from "@/lib/workspace-tokens/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

type Context = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: Context) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return tokenJson({ error: "Not authenticated." }, 401);
  const { id } = await context.params;
  if (!isTokenId(id)) return tokenJson({ error: "Token not found." }, 404);
  try {
    assertTokenOrigin(request);
  } catch (cause) {
    return tokenRequestError(cause) ?? tokenJson({ error: "Invalid token request." }, 400);
  }
  try {
    const result = await revokeWorkspaceApiToken(session.workspaceId, session.userId, id);
    if (!result.ok) {
      if (result.reason === "forbidden") return tokenJson({ error: "Workspace owner or admin access is required." }, 403);
      if (result.reason === "not_found") return tokenJson({ error: "Token not found." }, 404);
      return tokenJson({ error: "This token has already been revoked." }, 409);
    }
    return tokenJson({ token: result.value });
  } catch (cause) {
    console.error("dashboard_api_token_revoke_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return tokenJson({ error: "Token could not be revoked." }, 503);
  }
}
