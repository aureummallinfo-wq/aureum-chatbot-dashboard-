import { z } from "zod";
import { HttpRequestGuardError } from "@/lib/http/request-guard";
import { assertWidgetLeadOrigin, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import { verifiedWidgetSession, widgetBearer } from "@/lib/widget/session-auth";
import { getRecentConversationMessages } from "@/lib/widget/db";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export function OPTIONS(request: Request) { return widgetLeadOptions(request); }

export async function GET(request: Request) {
  try {
    assertWidgetLeadOrigin(request);
    const token = widgetBearer(request);
    const url = new URL(request.url);
    const workspaceKey = url.searchParams.get("workspaceKey");
    const conversationId = url.searchParams.get("conversationId");
    if (!token || !workspaceKey || !conversationId ||
        !/^pk_[A-Za-z0-9_-]{24,128}$/.test(workspaceKey) ||
        !z.uuid().safeParse(conversationId).success ||
        url.searchParams.size !== 2) {
      return widgetLeadJson(request, { error: { code: "session_not_found", message: "Chat session is unavailable." } }, 401);
    }
    const session = await verifiedWidgetSession({ workspaceKey, conversationId, sessionToken: token });
    if (!session) return widgetLeadJson(request, { error: { code: "session_not_found", message: "Chat session is unavailable." } }, 401);
    const messages = await getRecentConversationMessages(session.id, 20);
    return widgetLeadJson(request, {
      conversationId: session.id,
      expiresAt: new Date(session.expires_at).toISOString(),
      remainingTurns: Math.max(0, 40 - Number(session.chat_turn_count)),
      messages: messages.map((message) => ({
        role: message.role, content: message.content,
        createdAt: new Date(message.created_at).toISOString(),
      })),
    });
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return widgetLeadJson(request, { error: { code: "origin_not_allowed", message: "This widget origin is not allowed." } }, 403);
    }
    console.error("widget_session_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return widgetLeadJson(request, { error: { code: "session_unavailable", message: "Chat session could not be checked." } }, 503);
  }
}
