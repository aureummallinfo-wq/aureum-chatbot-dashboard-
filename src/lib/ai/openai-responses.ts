import { createHash } from "node:crypto";
import { z } from "zod";
import {
  ModelGenerationSchema,
  type GroundedAnswerModel,
  type GroundedModelInput,
} from "@/lib/ai/answer-service";
import { RELIABILITY_LIMITS } from "@/lib/reliability/contracts";
import { createBulkhead, createCircuitBreaker } from "@/lib/reliability/guard";

const OpenAIResponseSchema = z.object({
  id: z.string().min(1),
  output: z.array(
    z.object({
      type: z.string(),
      content: z
        .array(
          z.object({
            type: z.string(),
            text: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
});

type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type ReliableGroundedAnswerModel = GroundedAnswerModel & {
  reliability(): {
    circuit: { name: string; state: "closed" | "open" | "half_open"; consecutiveFailures: number; retryAfterMs: number };
    capacity: { name: string; active: number; queued: number; maxConcurrent: number; maxQueued: number };
    timeoutMs: number;
  };
};

function responseText(payload: z.infer<typeof OpenAIResponseSchema>) {
  return payload.output
    .flatMap((item) => item.content ?? [])
    .filter((content) => content.type === "output_text")
    .map((content) => content.text ?? "")
    .join("")
    .trim();
}

function promptFor(input: GroundedModelInput) {
  return JSON.stringify({
    task: "Rewrite the deterministic draft as one concise, warm customer reply.",
    language: input.language,
    rules: [
      "Use only the approved facts supplied below.",
      "Do not add prices, dates, availability, discounts, approvals, returns, payment details, or promises.",
      "Preserve starting-price qualifiers.",
      "Keep followUp null unless one short, useful question is needed.",
      "Never use the phrase As an AI.",
    ],
    approvedFacts: input.facts,
    deterministicDraft: input.draft,
    customerMessage: input.query,
  });
}

export function createOpenAIResponsesModel(options: {
  apiKey: string;
  model: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  now?: () => number;
}): ReliableGroundedAnswerModel {
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY is required.");
  if (!model) throw new Error("OPENAI_MODEL is required.");

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? RELIABILITY_LIMITS.openAiTimeoutMs;
  const bulkhead = createBulkhead({
    name: "openai_responses",
    maxConcurrent: RELIABILITY_LIMITS.modelConcurrency,
    maxQueued: RELIABILITY_LIMITS.modelQueue,
    overloadCode: "openai_capacity_exceeded",
  });
  const circuit = createCircuitBreaker({
    name: "openai",
    failureThreshold: RELIABILITY_LIMITS.providerFailureThreshold,
    resetAfterMs: RELIABILITY_LIMITS.providerResetAfterMs,
    now: options.now,
  });

  return {
    name: model,
    async generate(input) {
      return bulkhead.run(() => circuit.run(async () => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);

        try {
          const response = await fetchImpl("https://api.openai.com/v1/responses", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model,
              store: false,
              max_output_tokens: 300,
              instructions:
                "You are Aureum's controlled response editor. Return only the requested JSON and never invent facts.",
              input: promptFor(input),
              text: {
                verbosity: "low",
                format: {
                  type: "json_schema",
                  name: "aureum_grounded_reply",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      message: { type: "string", minLength: 2, maxLength: 700 },
                      followUp: { type: ["string", "null"] },
                    },
                    required: ["message", "followUp"],
                    additionalProperties: false,
                  },
                },
              },
            }),
            signal: controller.signal,
          });

          if (!response.ok) {
            throw new Error(`OpenAI Responses API returned HTTP ${response.status}.`);
          }

          const payload = OpenAIResponseSchema.parse(await response.json());
          const output = responseText(payload);
          if (!output) throw new Error("OpenAI response did not contain output text.");

          return {
            generation: ModelGenerationSchema.parse(JSON.parse(output)),
            responseId: payload.id,
          };
        } finally {
          clearTimeout(timeout);
        }
      }));
    },
    reliability() {
      return { circuit: circuit.snapshot(), capacity: bulkhead.snapshot(), timeoutMs };
    },
  };
}

let cachedModel: ReturnType<typeof createOpenAIResponsesModel> | null = null;
let cachedFingerprint: string | null = null;

export function openAIModelFromEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  const apiKey = environment.OPENAI_API_KEY?.trim();
  const model = environment.OPENAI_MODEL?.trim();
  if (!apiKey || !model) return null;
  const fingerprint = createHash("sha256").update(`${model}\0${apiKey}`, "utf8").digest("hex");
  if (!cachedModel || cachedFingerprint !== fingerprint) {
    cachedModel = createOpenAIResponsesModel({ apiKey, model });
    cachedFingerprint = fingerprint;
  }
  return cachedModel;
}

export function openAIModelReliabilityStatus(environment: NodeJS.ProcessEnv = process.env) {
  const model = openAIModelFromEnvironment(environment);
  return model
    ? { configured: true as const, model: model.name, ...model.reliability() }
    : { configured: false as const, model: null, circuit: null, capacity: null, timeoutMs: RELIABILITY_LIMITS.openAiTimeoutMs };
}
