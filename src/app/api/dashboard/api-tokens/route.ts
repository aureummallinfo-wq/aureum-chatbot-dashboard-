import { getSession } from "@/lib/auth/session";
import { readCreateTokenInput, tokenJson, tokenRequestError } from "@/lib/workspace-tokens/http";
import { createWorkspaceApiToken, listWorkspaceApiTokens } from "@/lib/workspace-tokens/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET() {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return tokenJson({ error: "Not authenticated." }, 401);
  try {
    const result = await listWorkspaceApiTokens(session.workspaceId, session.userId);
    if (!result) return tokenJson({ error: "Workspace owner or admin access is required." }, 403);
    return tokenJson(result);
  } catch (cause) {
    console.error("dashboard_api_tokens_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return tokenJson({ error: "Workspace API tokens are temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return tokenJson({ error: "Not authenticated." }, 401);
  let input: Awaited<ReturnType<typeof readCreateTokenInput>>;
  try {
    input = await readCreateTokenInput(request);
  } catch (cause) {
    return tokenRequestError(cause) ?? tokenJson({ error: "Invalid token request." }, 400);
  }
  try {
    const result = await createWorkspaceApiToken(session.workspaceId, session.userId, input);
    if (!result.ok) {
      if (result.reason === "forbidden") return tokenJson({ error: "Workspace owner or admin access is required." }, 403);
      return tokenJson({ error: "The workspace has reached its active token limit." }, 409);
    }
    return tokenJson(result.value, 201);
  } catch (cause) {
    console.error("dashboard_api_token_create_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return tokenJson({ error: "Token could not be created." }, 503);
  }
}
