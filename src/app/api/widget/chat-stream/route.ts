import { z, ZodError } from "zod";
import { getConversationStore } from "@/lib/sessions/neon-store";
import {
  createSessionService,
  SessionClosedError,
  SessionExpiredError,
  SessionNotFoundError,
  TurnIdempotencyConflictError,
  TurnInProgressError,
} from "@/lib/sessions/service";
import { runConversationTurn } from "@/lib/reliability/runtime";
import { getWorkspaceByPublicKey, type WidgetWorkspace } from "@/lib/widget/db";
import { assertWidgetLeadOrigin, assertWidgetWorkspaceOrigin, widgetLeadHeaders, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import { claimWidgetTurn, verifiedWidgetSession, widgetBearer, widgetTurnFingerprint, WIDGET_TURN_LIMIT } from "@/lib/widget/session-auth";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { rateLimitByIp } from "@/lib/http/rate-limit";
import { sanitizeChatMessage } from "@/lib/http/sanitize";
import { streamWidgetResponse } from "@/lib/widget/streaming";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ChatBodySchema = z.strictObject({
  message: z.string().trim().min(1).max(2_000),
  conversationId: z.uuid(),
  turnId: z.uuid(),
  workspaceKey: z.string().regex(/^pk_[A-Za-z0-9_-]{24,128}$/),
});

export function OPTIONS(request: Request) {
  return widgetLeadOptions(request);
}

function sseEvent(type: string, data: Record<string, unknown>): string {
  return `data: ${JSON.stringify({ type, ...data })}\n\n`;
}

function errorJson(request: Request, status: number, code: string, message: string, retryAfter?: number) {
  const response = widgetLeadJson(request, { error: { code, message } }, status);
  if (retryAfter) response.headers.set("Retry-After", String(retryAfter));
  return response;
}

function sessionService(workspace: WidgetWorkspace, emitToken: (token: string) => void, emitError: (message: string) => void) {
  return createSessionService({
    store: getConversationStore(),
    answer: (rawRequest) => streamWidgetResponse(workspace, rawRequest, {
      onToken: emitToken,
      onDone: () => undefined,
      onError: emitError,
    }),
  });
}

export async function POST(request: Request) {
  let input: z.infer<typeof ChatBodySchema>;
  try {
    assertWidgetLeadOrigin(request);
    input = ChatBodySchema.parse(await readJsonRequest(request, { maxBytes: 4 * 1024 }));
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) return errorJson(request, cause.status, cause.code, cause.message);
    return errorJson(request, 400, "invalid_request", "The chat request is invalid.");
  }

  input.message = sanitizeChatMessage(input.message);
  if (!input.message) return errorJson(request, 400, "invalid_request", "Message cannot be empty.");

  const rl = rateLimitByIp(request, "widget_stream", 30);
  if (!rl.allowed) return errorJson(request, 429, "rate_limited", "Too many requests.", rl.retryAfter);

  try {
    const workspace = await getWorkspaceByPublicKey(input.workspaceKey);
    if (!workspace) return errorJson(request, 404, "invalid_key", "No workspace found for this key.");
    const origin = assertWidgetWorkspaceOrigin(request, workspace.widget_allowed_origins);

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
    if (admission === "invalid") return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    if (admission === "conflict") return errorJson(request, 409, "idempotency_conflict", "This turn ID was already used for another message.");
    if (admission === "limit") return errorJson(request, 429, "turn_limit", "This chat has reached its message limit.");
    if (admission === "cooldown") return errorJson(request, 429, "cooldown", "Please wait a few seconds before sending another message.", 3);

    const remainingTurns = Math.max(
      0,
      WIDGET_TURN_LIMIT - Number(session.chat_turn_count) - (admission === "claimed" ? 1 : 0),
    );
    const encoder = new TextEncoder();
    let closed = false;
    let streamErrored = false;
    const stream = new ReadableStream({
      async start(controller) {
        const emit = (event: string, payload: Record<string, unknown>) => {
          if (!closed) controller.enqueue(encoder.encode(sseEvent(event, payload)));
        };
        emit("meta", { conversationId: session.id, turnId: input.turnId, remainingTurns });
        try {
          const result = await runConversationTurn(() => sessionService(
            workspace,
            (value) => emit("token", { token: value }),
            (message) => {
              streamErrored = true;
              emit("error", { message });
            },
          ).processTurn({
            conversationId: session.canonical_conversation_id,
            sessionToken: token,
            request: {
              turnId: input.turnId,
              message: input.message,
              offerHumanFollowUp: true,
            },
          }));

          if (!streamErrored && result.replayed) {
            emit("token", { token: result.answer.reply.message });
          }
          if (!streamErrored) emit("done", { remainingTurns });
        } catch (cause) {
          if (!streamErrored) {
            emit("error", { message: cause instanceof Error ? cause.message : "Chat unavailable" });
          }
        } finally {
          if (!closed) {
            closed = true;
            controller.close();
          }
        }
      },
      cancel() {
        closed = true;
      },
    });

    const headers = widgetLeadHeaders(request);
    headers.set("Content-Type", "text/event-stream");
    headers.set("Cache-Control", "no-cache, no-store");
    headers.set("Connection", "keep-alive");
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    return new Response(stream, { headers });
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) return errorJson(request, cause.status, cause.code, cause.message);
    if (cause instanceof ZodError) return errorJson(request, 400, "invalid_request", "The chat request is invalid.");
    if (cause instanceof SessionExpiredError) return errorJson(request, 410, "session_expired", "This chat session has expired.");
    if (cause instanceof SessionClosedError) return errorJson(request, 409, "session_closed", "This chat session is closed.");
    if (cause instanceof SessionNotFoundError) return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    if (cause instanceof TurnIdempotencyConflictError) return errorJson(request, 409, "idempotency_conflict", "This turn ID was already used for another message.");
    if (cause instanceof TurnInProgressError) return errorJson(request, 409, "turn_in_progress", "This message is already being processed.", 2);
    console.error("widget_stream_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return errorJson(request, 503, "widget_unavailable", "Chat is temporarily unavailable.");
  }
}

