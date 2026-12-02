import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AnswerRequestSchema, createAnswerService } from "@/lib/ai/answer-service";
import { openAIModelFromEnvironment } from "@/lib/ai/openai-responses";
import { CHANNEL_RELEASE_STATE } from "@/lib/platform/contract";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { withOperationalEvent } from "@/lib/operations/observer";
import type { AgentRuntimePin } from "@/lib/agents/contracts";
import { AgentDeploymentUnavailableError, resolveRuntimeAgent } from "@/lib/agents/runtime";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

function errorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function authorizedInternalRequest(request: Request) {
  const expected = process.env.CHATBOT_INTERNAL_API_SECRET?.trim();
  const provided = request.headers.get("x-aureum-internal-key")?.trim();
  if (!expected || !provided) return false;
  const expectedBytes = Buffer.from(expected, "utf8");
  const providedBytes = Buffer.from(provided, "utf8");
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

async function answerPost(request: Request, observed: { agent: AgentRuntimePin | null }) {
  try {
    if (!authorizedInternalRequest(request)) {
      return errorResponse(401, "internal_auth_required", "This endpoint is reserved for authorized internal testing.");
    }
    const body = await readJsonRequest(request, { maxBytes: 8_192 });
    const chatRequest = AnswerRequestSchema.parse(body);

    if (CHANNEL_RELEASE_STATE[chatRequest.channel] !== "active") {
      return errorResponse(409, "channel_not_active", "This conversation channel is not active yet.");
    }
    const agent = await resolveRuntimeAgent(chatRequest.channel);
    observed.agent = agent;

    const answer = createAnswerService({ model: openAIModelFromEnvironment() });
    const result = await answer(chatRequest);

    return NextResponse.json({ ...result, agent }, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof HttpRequestGuardError) {
      return errorResponse(error.status, error.code, error.message);
    }
    if (error instanceof SyntaxError) {
      return errorResponse(400, "invalid_json", "The request body must be valid JSON.");
    }
    if (error instanceof ZodError) {
      return errorResponse(400, "invalid_request", "The chat request is invalid.");
    }
    if (error instanceof AgentDeploymentUnavailableError) {
      return errorResponse(503, "agent_not_deployed", "The conversation agent is not available for this channel.");
    }
    console.error("answer_service_failed", { error: error instanceof Error ? error.name : "unknown" });
    return errorResponse(500, "answer_service_failed", "The answer service could not process this request.");
  }
}

export function POST(request: Request) {
  const observed: { agent: AgentRuntimePin | null } = { agent: null };
  return withOperationalEvent({
    operation: "chat.answer",
    method: "POST",
    handler: () => answerPost(request, observed),
    agentApplicable: true,
    agent: () => observed.agent,
  });
}

export function GET() {
  return NextResponse.json(
    { service: "aureum-chat", status: "ready", activeChannels: ["website"] },
    { headers: { "Cache-Control": "no-store" } },
  );
}
