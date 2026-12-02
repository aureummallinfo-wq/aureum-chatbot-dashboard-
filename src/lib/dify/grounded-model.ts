import "server-only";

import {
  ModelGenerationSchema,
  type GroundedAnswerModel,
  type GroundedModelInput,
  type ModelGeneration,
} from "@/lib/ai/answer-service";
import { difyClientFromEnvironment } from "@/lib/dify/client";
import type { DifyChatBlockingResponse, DifyChatInput } from "@/lib/dify/contracts";

export const DIFY_GROUNDED_MODEL_NAME = "aureum-private-engine-v1" as const;

export type DifyGroundedModelClient = {
  sendChatMessage(input: DifyChatInput): Promise<DifyChatBlockingResponse>;
};

export class DifyGroundedModelError extends Error {
  readonly code: "paused" | "invalid_output";

  constructor(code: "paused" | "invalid_output", message: string) {
    super(message);
    this.name = "DifyGroundedModelError";
    this.code = code;
  }
}

const StrictModelGenerationSchema = ModelGenerationSchema.strict();
const MAX_ENGINE_ANSWER_CHARACTERS = 4_096;

function jsonPayload(answer: string) {
  const trimmed = answer.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1] : trimmed;
}

export function parseDifyGroundedGeneration(answer: string): ModelGeneration {
  if (answer.length > MAX_ENGINE_ANSWER_CHARACTERS) {
    throw new DifyGroundedModelError(
      "invalid_output",
      "The private AI engine returned an invalid structured answer.",
    );
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(jsonPayload(answer));
  } catch {
    throw new DifyGroundedModelError(
      "invalid_output",
      "The private AI engine did not return the required structured answer.",
    );
  }

  const parsed = StrictModelGenerationSchema.safeParse(decoded);
  if (!parsed.success) {
    throw new DifyGroundedModelError(
      "invalid_output",
      "The private AI engine returned an invalid structured answer.",
    );
  }
  return parsed.data;
}

function engineInputs(input: GroundedModelInput) {
  return {
    language: input.language,
    approved_facts: JSON.stringify(input.facts),
    draft: JSON.stringify(input.draft),
  };
}

export function createDifyGroundedAnswerModel(options: {
  client: DifyGroundedModelClient;
  user: string;
}): GroundedAnswerModel {
  return {
    name: DIFY_GROUNDED_MODEL_NAME,
    async generate(input) {
      const result = await options.client.sendChatMessage({
        query: input.query,
        user: options.user,
        inputs: engineInputs(input),
      });

      if (result.event !== "message") {
        throw new DifyGroundedModelError(
          "paused",
          "The private AI engine paused instead of returning a customer answer.",
        );
      }

      return {
        generation: parseDifyGroundedGeneration(result.answer),
        // The upstream identifier is an internal engine implementation detail and
        // must not cross Aureum's browser-facing response boundary.
        responseId: null,
      };
    },
  };
}

export function difyGroundedAnswerModelFromEnvironment(options: {
  user: string;
}): GroundedAnswerModel {
  return createDifyGroundedAnswerModel({
    user: options.user,
    client: {
      sendChatMessage(input) {
        return difyClientFromEnvironment().sendChatMessage(input);
      },
    },
  });
}
