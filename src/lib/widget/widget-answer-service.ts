import "server-only";
import { z } from "zod";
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
} from "@/lib/widget/chat-context";

const LANGUAGE_MARKERS_ROMAN_URDU = new Set([
  "aap", "ap", "hai", "hain", "ka", "ke", "ki", "kya", "mein", "mujhe",
  "qeemat", "batao", "chahiye", "kitna", "kahan", "karna", "karain",
]);

export function detectLanguage(message: string): "en" | "roman-urdu" | "urdu" {
  if (/[?-?]/.test(message)) return "urdu";
  const words = message.toLowerCase().split(/\s+/);
  const romanUrduCount = words.filter((w) => LANGUAGE_MARKERS_ROMAN_URDU.has(w)).length;
  return romanUrduCount >= 2 ? "roman-urdu" : "en";
}

export function queryFingerprint(value: string) {
  let hash = 2166136261;
  for (const ch of value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `q-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function createWidgetAnswerService(workspace: WidgetAnswerWorkspace) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = widgetModelFromEnvironment();

  return async function answer(rawRequest: unknown): Promise<AnswerEnvelope> {
    const request = AnswerRequestSchema.parse(rawRequest);
    const createdAt = new Date();

    if (!apiKey) {
      return fallbackWidgetAnswer(request.message, createdAt, request.channel);
    }

    try {
      const context = await buildWidgetAnswerContext(workspace, request.message);
      const language = detectLanguage(request.message);
      if (context.factIds.length === 0) {
        return fallbackWidgetAnswer(request.message, createdAt, request.channel);
      }

      const chatResponse = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: 400,
          temperature: 0.3,
          messages: [
            { role: "system", content: context.systemPrompt },
            { role: "user", content: request.message },
          ],
        }),
      });

      if (!chatResponse.ok) {
        console.error("widget_openai_error", { status: chatResponse.status });
        return fallbackWidgetAnswer(request.message, createdAt, request.channel);
      }

      const json = await chatResponse.json();
      const reply = z.object({
        choices: z.array(z.object({
          message: z.object({ content: z.string().trim().min(2) }),
        })).min(1),
        id: z.string().min(1),
      }).parse(json);

      const message = reply.choices[0].message.content.slice(0, 700);

      return AnswerEnvelopeSchema.parse({
        serviceVersion: ANSWER_SERVICE_VERSION,
        requestId: crypto.randomUUID(),
        createdAt: createdAt.toISOString(),
        channel: request.channel,
        reply: {
          policyVersion: RESPONSE_POLICY_VERSION,
          knowledgeReleaseId: knowledgeRelease.id,
          language,
          disposition: "grounded_answer",
          message,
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
        provider: {
          mode: "model",
          model,
          responseId: reply.id,
        },
      });
    } catch (cause) {
      console.error("widget_openai_error", {
        error: cause instanceof Error ? cause.name : "unknown",
      });
      return fallbackWidgetAnswer(request.message, createdAt, request.channel);
    }
  };
}

export function fallbackWidgetAnswer(
  message: string,
  createdAt: Date,
  channel: AnswerEnvelope["channel"] = "website",
): AnswerEnvelope {
  const language = detectLanguage(message);
  const fallbackMessage = language === "urdu"
    ? "???? AI ???? ?????? ???? ??? ???? ??? ???? ???? (?? ?? ??) ?? +92 322 5551121 ?? ????? ?????"
    : language === "roman-urdu"
      ? "AI service abhi available nahi hai. Mr. Waqas (CEO) ko +92 322 5551121 par call ya WhatsApp karein."
      : "The AI service is temporarily unavailable. Please contact Mr. Waqas (CEO) at +92 322 5551121.";

  return AnswerEnvelopeSchema.parse({
    serviceVersion: ANSWER_SERVICE_VERSION,
    requestId: crypto.randomUUID(),
    createdAt: createdAt.toISOString(),
    channel,
    reply: {
      policyVersion: RESPONSE_POLICY_VERSION,
      knowledgeReleaseId: knowledgeRelease.id,
      language,
      disposition: "human_confirmation",
      message: fallbackMessage,
      followUp: null,
      factIds: [],
      conflictIds: [],
      restrictionId: null,
      requiresHumanConfirmation: true,
      leadAction: "offer_sales_follow_up",
      safetyFlags: ["knowledge_gap"],
    },
    retrieval: {
      releaseId: knowledgeRelease.id,
      factIds: [],
      conflictIds: [],
      restrictionId: null,
      queryFingerprint: queryFingerprint(message),
      asOf: createdAt.toISOString(),
    },
    provider: {
      mode: "deterministic",
      model: null,
      responseId: null,
    },
  });
}

