import {
  ANSWER_SERVICE_VERSION,
  AnswerEnvelopeSchema,
  AnswerRequestSchema,
  type AnswerEnvelope,
} from "@/lib/ai/answer-service";
import { RESPONSE_POLICY_VERSION } from "@/lib/policy/response";
import { knowledgeRelease } from "@/lib/knowledge/release";
import {
  buildWidgetAnswerContext,
  widgetModelFromEnvironment,
  type WidgetAnswerWorkspace,
} from "./chat-context";
import { detectLanguage, fallbackWidgetAnswer, queryFingerprint } from "./widget-answer-service";

export type StreamCallbacks = {
  onToken: (token: string) => void;
  onDone: (answer: AnswerEnvelope) => void;
  onError: (error: string) => void;
};

/**
 * Streams the provider response while returning the exact AnswerEnvelope that
 * the session service persists. This keeps the SSE transport and the durable
 * transcript on one execution path.
 */
export async function streamWidgetResponse(
  workspace: WidgetAnswerWorkspace,
  rawRequest: unknown,
  callbacks: StreamCallbacks,
): Promise<AnswerEnvelope> {
  const request = AnswerRequestSchema.parse(rawRequest);
  const createdAt = new Date();
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (!apiKey) {
    const fallback = fallbackWidgetAnswer(request.message, createdAt, request.channel);
    callbacks.onToken(fallback.reply.message);
    callbacks.onDone(fallback);
    return fallback;
  }

  let context;
  try {
    context = await buildWidgetAnswerContext(workspace, request.message);
  } catch {
    const fallback = fallbackWidgetAnswer(request.message, createdAt, request.channel);
    callbacks.onToken(fallback.reply.message);
    callbacks.onDone(fallback);
    return fallback;
  }

  if (context.factIds.length === 0) {
    const fallback = fallbackWidgetAnswer(request.message, createdAt, request.channel);
    callbacks.onToken(fallback.reply.message);
    callbacks.onDone(fallback);
    return fallback;
  }

  const model = widgetModelFromEnvironment();
  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: 400,
          temperature: 0.3,
          stream: true,
          messages: [
            { role: "system", content: context.systemPrompt },
            { role: "user", content: request.message },
          ],
        }),
      });
      if (response.ok && response.body) break;
      if (response.status < 500) break;
    } catch {
      if (attempt === 1) {
        const fallback = fallbackWidgetAnswer(request.message, createdAt, request.channel);
        callbacks.onToken(fallback.reply.message);
        callbacks.onDone(fallback);
        return fallback;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  if (!response?.ok || !response.body) {
    const fallback = fallbackWidgetAnswer(request.message, createdAt, request.channel);
    callbacks.onToken(fallback.reply.message);
    callbacks.onDone(fallback);
    return fallback;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let responseId: string | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data: ")) continue;
        const data = trimmed.slice(6);
        if (data === "[DONE]") break;
        try {
          const parsed = JSON.parse(data) as {
            id?: string;
            choices?: Array<{ delta?: { content?: string } }>;
          };
          if (parsed.id) responseId = parsed.id;
          const token = parsed.choices?.[0]?.delta?.content;
          if (token && fullText.length < 700) {
            const remaining = 700 - fullText.length;
            const boundedToken = token.slice(0, remaining);
            fullText += boundedToken;
            if (boundedToken) callbacks.onToken(boundedToken);
          }
        } catch {
          // Providers may include keep-alive or incomplete SSE frames.
        }
      }
    }
  } catch {
    callbacks.onError("Stream interrupted");
    throw new Error("Widget provider stream interrupted");
  }

  if (fullText.trim().length < 2) {
    const fallback = fallbackWidgetAnswer(request.message, createdAt, request.channel);
    callbacks.onToken(fallback.reply.message);
    callbacks.onDone(fallback);
    return fallback;
  }

  const language = detectLanguage(request.message);
  const answer = AnswerEnvelopeSchema.parse({
    serviceVersion: ANSWER_SERVICE_VERSION,
    requestId: crypto.randomUUID(),
    createdAt: createdAt.toISOString(),
    channel: request.channel,
    reply: {
      policyVersion: RESPONSE_POLICY_VERSION,
      knowledgeReleaseId: knowledgeRelease.id,
      language,
      disposition: "grounded_answer",
      message: fullText.trim(),
      followUp: request.offerHumanFollowUp
        ? "Would you like to speak with an authorized team member?"
        : null,
      factIds: context.factIds,
      conflictIds: [],
      restrictionId: null,
      requiresHumanConfirmation: false,
      leadAction: "none",
      safetyFlags: [],
    },
    retrieval: {
      releaseId: knowledgeRelease.id,
      factIds: context.factIds,
      conflictIds: [],
      restrictionId: null,
      queryFingerprint: queryFingerprint(request.message),
      asOf: createdAt.toISOString(),
    },
    provider: { mode: "model", model, responseId },
  });
  callbacks.onDone(answer);
  return answer;
}

