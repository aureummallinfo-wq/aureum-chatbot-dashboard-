import { getSession } from "@/lib/auth/session";
import { isTokenId, readRotateTokenInput, tokenJson, tokenRequestError } from "@/lib/workspace-tokens/http";
import { rotateWorkspaceApiToken } from "@/lib/workspace-tokens/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return tokenJson({ error: "Not authenticated." }, 401);
  const { id } = await context.params;
  if (!isTokenId(id)) return tokenJson({ error: "Token not found." }, 404);
  let expiresAt: string;
  try {
    expiresAt = await readRotateTokenInput(request);
  } catch (cause) {
    return tokenRequestError(cause) ?? tokenJson({ error: "Invalid token request." }, 400);
  }
  try {
    const result = await rotateWorkspaceApiToken(session.workspaceId, session.userId, id, expiresAt);
    if (!result.ok) {
      if (result.reason === "forbidden") return tokenJson({ error: "Workspace owner or admin access is required." }, 403);
      if (result.reason === "not_found") return tokenJson({ error: "Token not found." }, 404);
      return tokenJson({ error: "This token cannot be rotated or the workspace has reached its active token limit." }, 409);
    }
    return tokenJson(result.value, 201);
  } catch (cause) {
    console.error("dashboard_api_token_rotate_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return tokenJson({ error: "Token could not be rotated." }, 503);
  }
}
