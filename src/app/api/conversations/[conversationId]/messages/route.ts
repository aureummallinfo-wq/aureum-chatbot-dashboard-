import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createAnswerService } from "@/lib/ai/answer-service";
import { openAIModelFromEnvironment } from "@/lib/ai/openai-responses";
import { getConversationStore } from "@/lib/sessions/neon-store";
import { SESSION_CONTRACT_VERSION } from "@/lib/sessions/contracts";
import {
  HttpRequestGuardError,
  assertRequestOriginAllowed,
  corsHeadersForRequest,
  readJsonRequest,
} from "@/lib/http/request-guard";
import { withOperationalEvent } from "@/lib/operations/observer";
import { ReliabilityOverloadError } from "@/lib/reliability/guard";
import { runConversationTurn } from "@/lib/reliability/runtime";
import type { AgentRuntimePin } from "@/lib/agents/contracts";
import {
  SessionClosedError,
  SessionExpiredError,
  SessionNotFoundError,
  TurnInProgressError,
  TurnIdempotencyConflictError,
  createSessionService,
} from "@/lib/sessions/service";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

type RouteContext = { params: Promise<{ conversationId: string }> };

function response(request: Request, status: number, body: unknown, extraHeaders: HeadersInit = {}) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...corsHeadersForRequest(request),
      ...Object.fromEntries(new Headers(extraHeaders)),
    },
  });
}

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
}

function sessions() {
  return createSessionService({
    store: getConversationStore(),
    answer: createAnswerService({ model: openAIModelFromEnvironment() }),
  });
}

async function conversationTurnPost(request: Request, context: RouteContext, observed: { agent: AgentRuntimePin | null }) {
  try {
    assertRequestOriginAllowed(request);
    const token = bearerToken(request);
    if (!token) return response(request, 401, { error: { code: "session_token_required", message: "A session bearer token is required." } });
    const { conversationId } = await context.params;
    const result = await runConversationTurn(async () => sessions().processTurn({
      conversationId,
      sessionToken: token,
      request: await readJsonRequest(request, { maxBytes: 8_192, requireAllowedOrigin: true }),
    }));
    observed.agent = result.agent;
    return response(request, 200, result);
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return response(request, error.status, { error: { code: error.code, message: error.message } });
    if (error instanceof SyntaxError) return response(request, 400, { error: { code: "invalid_json", message: "The request body must be valid JSON." } });
    if (error instanceof ZodError) return response(request, 400, { error: { code: "invalid_request", message: "The message request is invalid." } });
    if (error instanceof SessionNotFoundError) return response(request, 404, { error: { code: "session_not_found", message: "The conversation session was not found." } });
    if (error instanceof SessionExpiredError) return response(request, 410, { error: { code: "session_expired", message: "This conversation session has expired." } });
    if (error instanceof SessionClosedError) return response(request, 409, { error: { code: "session_closed", message: "This conversation session is closed." } });
    if (error instanceof TurnInProgressError) return response(request, 409, { error: { code: "turn_in_progress", message: "This message is already being processed." } }, { "Retry-After": "2" });
    if (error instanceof TurnIdempotencyConflictError) return response(request, 409, { error: { code: "idempotency_conflict", message: "This turn ID was already used for another message." } });
    if (error instanceof ReliabilityOverloadError) return response(request, 503, { error: { code: "conversation_overloaded", message: "Conversation capacity is temporarily full. Please retry shortly." } }, { "Retry-After": "2" });
    console.error("conversation_turn_failed", { error: error instanceof Error ? error.name : "unknown" });
    return response(request, 503, { error: { code: "conversation_unavailable", message: "The conversation could not be processed." } });
  }
}

export function POST(request: Request, context: RouteContext) {
  const observed: { agent: AgentRuntimePin | null } = { agent: null };
  return withOperationalEvent({
    operation: "conversation.turn",
    method: "POST",
    handler: () => conversationTurnPost(request, context, observed),
    agentApplicable: true,
    agent: () => observed.agent,
  });
}

async function conversationTranscriptGet(request: Request, context: RouteContext, observed: { agent: AgentRuntimePin | null }) {
  try {
    assertRequestOriginAllowed(request);
    const token = bearerToken(request);
    if (!token) return response(request, 401, { error: { code: "session_token_required", message: "A session bearer token is required." } });
    const { conversationId } = await context.params;
    const url = new URL(request.url);
    const afterSequence = Number(url.searchParams.get("after") ?? "0");
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const service = sessions();
    observed.agent = await service.agentPin({ conversationId, sessionToken: token });
    const messages = await service.transcript({ conversationId, sessionToken: token, afterSequence, limit });
    return response(request, 200, { sessionContractVersion: SESSION_CONTRACT_VERSION, conversationId, messages });
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return response(request, error.status, { error: { code: error.code, message: error.message } });
    if (error instanceof ZodError) return response(request, 400, { error: { code: "invalid_request", message: "The transcript request is invalid." } });
    if (error instanceof SessionNotFoundError) return response(request, 404, { error: { code: "session_not_found", message: "The conversation session was not found." } });
    console.error("conversation_transcript_failed", { error: error instanceof Error ? error.name : "unknown" });
    return response(request, 503, { error: { code: "transcript_unavailable", message: "The transcript is temporarily unavailable." } });
  }
}

export function GET(request: Request, context: RouteContext) {
  const observed: { agent: AgentRuntimePin | null } = { agent: null };
  return withOperationalEvent({
    operation: "conversation.transcript",
    method: "GET",
    handler: () => conversationTranscriptGet(request, context, observed),
    agentApplicable: true,
    agent: () => observed.agent,
  });
}

async function conversationCloseDelete(request: Request, context: RouteContext, observed: { agent: AgentRuntimePin | null }) {
  try {
    assertRequestOriginAllowed(request);
    const token = bearerToken(request);
    if (!token) return response(request, 401, { error: { code: "session_token_required", message: "A session bearer token is required." } });
    const { conversationId } = await context.params;
    const service = sessions();
    observed.agent = await service.agentPin({ conversationId, sessionToken: token });
    return response(request, 200, await service.close({ conversationId, sessionToken: token }));
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return response(request, error.status, { error: { code: error.code, message: error.message } });
    if (error instanceof ZodError) return response(request, 400, { error: { code: "invalid_request", message: "The conversation ID is invalid." } });
    if (error instanceof SessionNotFoundError) return response(request, 404, { error: { code: "session_not_found", message: "The conversation session was not found." } });
    console.error("conversation_close_failed", { error: error instanceof Error ? error.name : "unknown" });
    return response(request, 503, { error: { code: "conversation_unavailable", message: "The conversation could not be closed." } });
  }
}

export function DELETE(request: Request, context: RouteContext) {
  const observed: { agent: AgentRuntimePin | null } = { agent: null };
  return withOperationalEvent({
    operation: "conversation.close",
    method: "DELETE",
    handler: () => conversationCloseDelete(request, context, observed),
    agentApplicable: true,
    agent: () => observed.agent,
  });
}

export function OPTIONS(request: Request) {
  try {
    assertRequestOriginAllowed(request);
    return new Response(null, { status: 204, headers: corsHeadersForRequest(request) });
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return response(request, error.status, { error: { code: error.code, message: error.message } });
    return response(request, 400, { error: { code: "invalid_preflight", message: "The preflight request is invalid." } });
  }
}

