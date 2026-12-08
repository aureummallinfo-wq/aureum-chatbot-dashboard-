import { z, ZodError } from "zod";
import { getConversationStore } from "@/lib/sessions/neon-store";
import { createSessionService, SessionClosedError, SessionExpiredError, SessionNotFoundError, TurnIdempotencyConflictError, TurnInProgressError } from "@/lib/sessions/service";
import { ReliabilityOverloadError } from "@/lib/reliability/guard";
import { runConversationTurn } from "@/lib/reliability/runtime";
import { getWorkspaceByPublicKey, type WidgetWorkspace } from "@/lib/widget/db";
import { assertWidgetLeadOrigin, assertWidgetWorkspaceOrigin, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import { claimWidgetTurn, verifiedWidgetSession, widgetBearer, widgetTurnFingerprint, WIDGET_TURN_LIMIT } from "@/lib/widget/session-auth";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { createWidgetAnswerService } from "@/lib/widget/widget-answer-service";
import { rateLimitByIp } from "@/lib/http/rate-limit";
import { sanitizeChatMessage } from "@/lib/http/sanitize";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const ChatBodySchema = z.strictObject({
  message: z.string().trim().min(1).max(2_000),
  conversationId: z.uuid(),
  turnId: z.uuid(),
  workspaceKey: z.string().regex(/^pk_[A-Za-z0-9_-]{24,128}$/),
});

export function OPTIONS(request: Request) {
  return widgetLeadOptions(request);
}

function errorJson(
  request: Request,
  status: number,
  code: string,
  message: string,
  retryAfter?: number,
) {
  const response = widgetLeadJson(request, { error: { code, message } }, status);
  if (retryAfter) response.headers.set("Retry-After", String(retryAfter));
  return response;
}

function sessionService(workspace: WidgetWorkspace) {
  return createSessionService({
    store: getConversationStore(),
    answer: createWidgetAnswerService({
      id: workspace.id,
      name: workspace.name,
      widget_bot_name: workspace.widget_bot_name,
      widget_system_prompt: workspace.widget_system_prompt,
    }),
  });
}

export async function POST(request: Request) {
  let input: z.infer<typeof ChatBodySchema>;
  try {
    assertWidgetLeadOrigin(request);
    input = ChatBodySchema.parse(await readJsonRequest(request, { maxBytes: 4 * 1024 }));
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return errorJson(request, cause.status, cause.code, cause.message);
    }
    if (cause instanceof SyntaxError) {
      return errorJson(request, 400, "invalid_json", "Request body must be valid JSON.");
    }
    return errorJson(request, 400, "invalid_request", "The chat request is invalid.");
  }

  input.message = sanitizeChatMessage(input.message);
  if (!input.message) return errorJson(request, 400, "invalid_request", "Message cannot be empty.");

  const rl = rateLimitByIp(request, "widget_chat", 30);
  if (!rl.allowed) return errorJson(request, 429, "rate_limited", "Too many requests.", rl.retryAfter);

  try {
    const workspace = await getWorkspaceByPublicKey(input.workspaceKey);
    if (!workspace) return errorJson(request, 404, "invalid_key", "No workspace found for this key.");
    assertWidgetWorkspaceOrigin(request, workspace.widget_allowed_origins);

    const token = widgetBearer(request);
    if (!token) return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    const session = await verifiedWidgetSession({
      workspaceKey: input.workspaceKey,
      conversationId: input.conversationId,
      sessionToken: token,
    });
    if (!session || session.workspace_id !== workspace.id) {
      return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    }

    const admission = await claimWidgetTurn({
      workspaceId: workspace.id,
      conversationId: session.id,
      sessionToken: token,
      turnId: input.turnId,
      requestFingerprint: widgetTurnFingerprint(input.message),
    });
    if (admission === "invalid") {
      return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    }
    if (admission === "conflict") {
      return errorJson(request, 409, "idempotency_conflict", "This turn ID was already used for another message.");
    }
    if (admission === "limit") {
      return errorJson(request, 429, "turn_limit", "This chat has reached its message limit.");
    }
    if (admission === "cooldown") {
      return errorJson(request, 429, "cooldown", "Please wait a few seconds before sending another message.", 3);
    }

    const result = await runConversationTurn(() => sessionService(workspace).processTurn({
      conversationId: session.canonical_conversation_id,
      sessionToken: token,
      request: {
        turnId: input.turnId,
        message: input.message,
        offerHumanFollowUp: true,
      },
    }));

    return widgetLeadJson(request, {
      conversationId: session.id,
      turnId: result.turnId,
      message: result.answer.reply.message,
      answer: result.answer,
      replayed: result.replayed,
      remainingTurns: Math.max(
        0,
        WIDGET_TURN_LIMIT - Number(session.chat_turn_count) - (admission === "claimed" ? 1 : 0),
      ),
    });
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return errorJson(request, cause.status, cause.code, cause.message);
    }
    if (cause instanceof ZodError) {
      return errorJson(request, 400, "invalid_request", "The chat request is invalid.");
    }
    if (cause instanceof SessionExpiredError) {
      return errorJson(request, 410, "session_expired", "This chat session has expired.");
    }
    if (cause instanceof SessionClosedError) {
      return errorJson(request, 409, "session_closed", "This chat session is closed.");
    }
    if (cause instanceof SessionNotFoundError) {
      return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    }
    if (cause instanceof TurnIdempotencyConflictError) {
      return errorJson(request, 409, "idempotency_conflict", "This turn ID was already used for another message.");
    }
    if (cause instanceof TurnInProgressError) {
      return errorJson(request, 409, "turn_in_progress", "This message is already being processed.", 2);
    }
    if (cause instanceof ReliabilityOverloadError) {
      return errorJson(request, 503, "conversation_overloaded", "Chat capacity is temporarily full.", 2);
    }
    console.error("widget_chat_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return errorJson(request, 503, "widget_unavailable", "Chat is temporarily unavailable.");
  }
}


