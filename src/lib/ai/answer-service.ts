import { z } from "zod";
import { ChannelSchema } from "@/lib/platform/contract";
import {
  StructuredReplySchema,
  buildStructuredReply,
  type ResponseLanguage,
  type StructuredReply,
} from "@/lib/policy/response";
import { retrieveKnowledge, type RetrievalResult } from "@/lib/retrieval";

export const ANSWER_SERVICE_VERSION = "aureum-answer-service-2026-11-28.v1" as const;

export const AnswerRequestSchema = z.object({
  message: z.string().trim().min(1).max(2_000),
  channel: ChannelSchema.default("website"),
  offerHumanFollowUp: z.boolean().default(true),
});

export type AnswerRequest = z.infer<typeof AnswerRequestSchema>;

export const ModelGenerationSchema = z.object({
  message: z.string().trim().min(2).max(700),
  followUp: z.string().trim().min(2).max(180).nullable(),
});

export type ModelGeneration = z.infer<typeof ModelGenerationSchema>;

export type GroundedModelInput = {
  query: string;
  language: ResponseLanguage;
  facts: Array<{
    id: string;
    approvedWording: string;
  }>;
  draft: Pick<StructuredReply, "message" | "followUp">;
};

export type GroundedAnswerModel = {
  readonly name: string;
  generate(input: GroundedModelInput): Promise<{
    generation: ModelGeneration;
    responseId: string | null;
  }>;
};

export const AnswerEnvelopeSchema = z.object({
  serviceVersion: z.literal(ANSWER_SERVICE_VERSION),
  requestId: z.uuid(),
  createdAt: z.iso.datetime(),
  channel: ChannelSchema,
  reply: StructuredReplySchema,
  retrieval: z.object({
    releaseId: z.string().min(3),
    factIds: z.array(z.string()),
    conflictIds: z.array(z.string()),
    restrictionId: z.string().nullable(),
    queryFingerprint: z.string().regex(/^q-[a-f0-9]{8}$/),
    asOf: z.iso.datetime(),
  }),
  provider: z.object({
    mode: z.enum(["deterministic", "model", "deterministic_fallback"]),
    model: z.string().nullable(),
    responseId: z.string().nullable(),
  }),
});

export type AnswerEnvelope = z.infer<typeof AnswerEnvelopeSchema>;

function normalizedClosedContractText(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function modelGenerationIsGrounded(
  generation: ModelGeneration,
  result: RetrievalResult,
  deterministicDraft: Pick<ModelGeneration, "message" | "followUp">,
) {
  if (result.disposition !== "facts" || result.facts.length === 0) return false;

  // This is deliberately a closed contract: the private model may route and
  // return the approved draft, but it cannot add, remove, or paraphrase a
  // customer-visible claim. Unicode and whitespace normalization tolerate
  // transport formatting without expanding the set of accepted wording.
  if (
    normalizedClosedContractText(generation.message)
    !== normalizedClosedContractText(deterministicDraft.message)
  ) return false;

  if (generation.followUp === null || deterministicDraft.followUp === null) {
    return generation.followUp === deterministicDraft.followUp;
  }

  return normalizedClosedContractText(generation.followUp)
    === normalizedClosedContractText(deterministicDraft.followUp);
}

function approvedWording(result: RetrievalResult, language: ResponseLanguage) {
  return result.facts.map((fact) => ({
    id: fact.id,
    approvedWording:
      language === "roman-urdu" && fact.publicWording.romanUrdu
        ? fact.publicWording.romanUrdu
        : language === "urdu"
          ? fact.publicWording.urdu
        : fact.publicWording.en,
  }));
}

export function createAnswerService(options: {
  model?: GroundedAnswerModel | null;
  now?: () => Date;
  requestId?: () => string;
} = {}) {
  const model = options.model ?? null;
  const now = options.now ?? (() => new Date());
  const requestId = options.requestId ?? (() => crypto.randomUUID());

  return async function answer(rawRequest: unknown): Promise<AnswerEnvelope> {
    const request = AnswerRequestSchema.parse(rawRequest);
    const createdAt = now();
    const retrieval = retrieveKnowledge(request.message, { asOf: createdAt, limit: 2 });
    const deterministicReply = buildStructuredReply(request.message, retrieval, {
      offerHumanFollowUp: request.offerHumanFollowUp,
    });

    let reply = deterministicReply;
    let mode: "deterministic" | "model" | "deterministic_fallback" = "deterministic";
    let responseId: string | null = null;

    if (model && retrieval.disposition === "facts") {
      try {
        const result = await model.generate({
          query: request.message,
          language: deterministicReply.language,
          facts: approvedWording(retrieval, deterministicReply.language),
          draft: {
            message: deterministicReply.message,
            followUp: deterministicReply.followUp,
          },
        });
        const generation = ModelGenerationSchema.parse(result.generation);

        if (!modelGenerationIsGrounded(generation, retrieval, {
          message: deterministicReply.message,
          followUp: deterministicReply.followUp,
        })) {
          throw new Error("Model generation was not grounded in the approved facts.");
        }

        reply = StructuredReplySchema.parse({
          ...deterministicReply,
          message: generation.message,
          followUp: request.offerHumanFollowUp ? generation.followUp : null,
        });
        mode = "model";
        responseId = result.responseId;
      } catch {
        mode = "deterministic_fallback";
      }
    }

    return AnswerEnvelopeSchema.parse({
      serviceVersion: ANSWER_SERVICE_VERSION,
      requestId: requestId(),
      createdAt: createdAt.toISOString(),
      channel: request.channel,
      reply,
      retrieval: retrieval.trace,
      provider: {
        mode,
        model: model?.name ?? null,
        responseId,
      },
    });
  };
}
