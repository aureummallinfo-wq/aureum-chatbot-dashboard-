import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CHANNEL_RELEASE_STATE } from "@/lib/platform/contract";
import { CreateConversationRequestSchema } from "@/lib/sessions/contracts";
import { getConversationStore } from "@/lib/sessions/neon-store";
import { createSessionService } from "@/lib/sessions/service";
import { createAnswerService } from "@/lib/ai/answer-service";
import {
  HttpRequestGuardError,
  assertRequestOriginAllowed,
  corsHeadersForRequest,
  readJsonRequest,
} from "@/lib/http/request-guard";
import { withOperationalEvent } from "@/lib/operations/observer";
import { AgentDeploymentUnavailableError, resolveRuntimeAgent } from "@/lib/agents/runtime";
import type { AgentRuntimePin } from "@/lib/agents/contracts";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

function response(request: Request, status: number, body: unknown) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...corsHeadersForRequest(request) },
  });
}

async function createConversationPost(request: Request, observed: { agent: AgentRuntimePin | null }) {
  try {
    const input = CreateConversationRequestSchema.parse(await readJsonRequest(request, {
      maxBytes: 16_384,
      requireAllowedOrigin: true,
    }));
    if (CHANNEL_RELEASE_STATE[input.channel] !== "active") {
      return response(request, 409, { error: { code: "channel_not_active", message: "This conversation channel is not active yet." } });
    }
    const agent = await resolveRuntimeAgent(input.channel);
    const sessions = createSessionService({
      store: getConversationStore(),
      answer: createAnswerService(),
      agent,
    });
    const result = await sessions.createConversation(input);
    observed.agent = result.conversation.agent;
    return response(request, 201, result);
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return response(request, error.status, { error: { code: error.code, message: error.message } });
    if (error instanceof SyntaxError) return response(request, 400, { error: { code: "invalid_json", message: "The request body must be valid JSON." } });
    if (error instanceof ZodError) return response(request, 400, { error: { code: "invalid_request", message: "The conversation request is invalid." } });
    if (error instanceof AgentDeploymentUnavailableError) return response(request, 503, { error: { code: "agent_not_deployed", message: "The conversation agent is not available for this channel." } });
    console.error("conversation_create_failed", { error: error instanceof Error ? error.name : "unknown" });
    return response(request, 503, { error: { code: "session_store_unavailable", message: "Conversation storage is temporarily unavailable." } });
  }
}

export function POST(request: Request) {
  const observed: { agent: AgentRuntimePin | null } = { agent: null };
  return withOperationalEvent({
    operation: "conversation.create",
    method: "POST",
    handler: () => createConversationPost(request, observed),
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
