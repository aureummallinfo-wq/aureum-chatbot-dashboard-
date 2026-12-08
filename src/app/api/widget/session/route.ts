import { z } from "zod";
import { getConversationStore } from "@/lib/sessions/neon-store";
import { createSessionService, SessionNotFoundError } from "@/lib/sessions/service";
import { HttpRequestGuardError } from "@/lib/http/request-guard";
import { getWorkspaceByPublicKey } from "@/lib/widget/db";
import { assertWidgetLeadOrigin, assertWidgetWorkspaceOrigin, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import { verifiedWidgetSession, widgetBearer, WIDGET_TURN_LIMIT } from "@/lib/widget/session-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export function OPTIONS(request: Request) {
  return widgetLeadOptions(request);
}

function sessions() {
  return createSessionService({
    store: getConversationStore(),
    answer: async () => {
      throw new Error("Session inspection does not generate an answer.");
    },
  });
}

function sessionQuery(request: Request) {
  const url = new URL(request.url);
  const workspaceKey = url.searchParams.get("workspaceKey");
  const conversationId = url.searchParams.get("conversationId");
  if (
    !workspaceKey
    || !conversationId
    || !/^pk_[A-Za-z0-9_-]{24,128}$/.test(workspaceKey)
    || !z.uuid().safeParse(conversationId).success
    || url.searchParams.size !== 2
  ) return null;
  return { workspaceKey, conversationId };
}

async function authorizedSession(request: Request) {
  assertWidgetLeadOrigin(request);
  const token = widgetBearer(request);
  const query = sessionQuery(request);
  if (!token || !query) return null;
  const workspace = await getWorkspaceByPublicKey(query.workspaceKey);
  if (!workspace) return null;
  assertWidgetWorkspaceOrigin(request, workspace.widget_allowed_origins);
  const session = await verifiedWidgetSession({
    ...query,
    sessionToken: token,
  });
  if (!session || session.workspace_id !== workspace.id) return null;
  return { token, session };
}

export async function GET(request: Request) {
  try {
    const authorized = await authorizedSession(request);
    if (!authorized) {
      return widgetLeadJson(request, { error: { code: "session_not_found", message: "Chat session is unavailable." } }, 401);
    }
    const messages = await sessions().transcript({
      conversationId: authorized.session.canonical_conversation_id,
      sessionToken: authorized.token,
      limit: 100,
    });
    return widgetLeadJson(request, {
      conversationId: authorized.session.id,
      expiresAt: new Date(authorized.session.expires_at).toISOString(),
      remainingTurns: Math.max(0, WIDGET_TURN_LIMIT - Number(authorized.session.chat_turn_count)),
      messages: messages.map((message) => ({
        role: message.role,
        content: message.content,
        createdAt: message.createdAt,
        sequence: message.sequence,
      })),
    });
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return widgetLeadJson(request, { error: { code: cause.code, message: cause.message } }, cause.status);
    }
    if (cause instanceof SessionNotFoundError) {
      return widgetLeadJson(request, { error: { code: "session_not_found", message: "Chat session is unavailable." } }, 401);
    }
    console.error("widget_session_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return widgetLeadJson(request, { error: { code: "session_unavailable", message: "Chat session could not be checked." } }, 503);
  }
}

export async function DELETE(request: Request) {
  try {
    const authorized = await authorizedSession(request);
    if (!authorized) {
      return widgetLeadJson(request, { error: { code: "session_not_found", message: "Chat session is unavailable." } }, 401);
    }
    await sessions().close({
      conversationId: authorized.session.canonical_conversation_id,
      sessionToken: authorized.token,
    });
    return widgetLeadJson(request, { closed: true });
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return widgetLeadJson(request, { error: { code: cause.code, message: cause.message } }, cause.status);
    }
    if (cause instanceof SessionNotFoundError) {
      return widgetLeadJson(request, { error: { code: "session_not_found", message: "Chat session is unavailable." } }, 401);
    }
    console.error("widget_session_close_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return widgetLeadJson(request, { error: { code: "session_unavailable", message: "Chat session could not be closed." } }, 503);
  }
}


