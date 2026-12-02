import { NextResponse } from "next/server";
import { getIdentitySession, createSession } from "@/lib/auth/session";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { listUserWorkspaces, switchUserWorkspace } from "@/lib/team/workspaces";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function errorResponse(error: unknown) {
  if (error instanceof HttpRequestGuardError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: "Invalid JSON request body." }, 400);
  return json({ error: "Workspace access is temporarily unavailable." }, 503);
}

export async function GET() {
  const session = await getIdentitySession();
  if (!session) return json({ error: "Sign in to continue." }, 401);

  try {
    const workspaces = await listUserWorkspaces(session.userId);
    const activeWorkspaceId = workspaces.some((workspace) => workspace.id === session.workspaceId)
      ? session.workspaceId
      : null;
    return json({ workspaces, activeWorkspaceId });
  } catch {
    return json({ error: "Workspace access is temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  const session = await getIdentitySession();
  if (!session) return json({ error: "Sign in to continue." }, 401);

  const origin = request.headers.get("origin");
  if (
    !origin ||
    origin !== new URL(request.url).origin ||
    request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site"
  ) return json({ error: "This request origin is not allowed." }, 403);

  let body: unknown;
  try {
    body = await readJsonRequest(request, { maxBytes: 1024 });
  } catch (error) {
    return errorResponse(error);
  }

  if (
    !body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, "workspaceId") ||
    typeof (body as { workspaceId: unknown }).workspaceId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      (body as { workspaceId: string }).workspaceId,
    )
  ) return json({ error: "Provide a valid workspace." }, 400);

  try {
    const workspace = await switchUserWorkspace(
      session.userId,
      (body as { workspaceId: string }).workspaceId,
    );
    if (!workspace) return json({ error: "You do not have access to this workspace." }, 403);
    await createSession(session.userId, workspace.role, workspace.id);
    return json({ workspaceId: workspace.id });
  } catch {
    return json({ error: "Workspace access is temporarily unavailable." }, 503);
  }
}
