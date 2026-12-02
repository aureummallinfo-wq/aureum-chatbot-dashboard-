import { describe, expect, it, vi } from "vitest";
import {
  ANSWER_SERVICE_VERSION,
  createAnswerService,
  modelGenerationIsGrounded,
  type GroundedAnswerModel,
  type GroundedModelInput,
} from "@/lib/ai/answer-service";
import { retrieveKnowledge } from "@/lib/retrieval";

const fixedDate = new Date("2026-11-28T10:00:00.000Z");
const fixedRequestId = "594fdfef-860c-4673-b21a-33f8e77d4889";

function service(model?: GroundedAnswerModel | null) {
  return createAnswerService({
    model,
    now: () => fixedDate,
    requestId: () => fixedRequestId,
  });
}

describe("Goal 04 grounded answer service", () => {
  it("returns a versioned deterministic envelope when no model is configured", async () => {
    const result = await service()({ message: "What is the studio price?" });
    expect(result.serviceVersion).toBe(ANSWER_SERVICE_VERSION);
    expect(result.requestId).toBe(fixedRequestId);
    expect(result.provider.mode).toBe("deterministic");
    expect(result.reply.factIds).toContain("fact.price.studio.starting");
    expect(result.retrieval.queryFingerprint).toMatch(/^q-[a-f0-9]{8}$/);
  });

  it("accepts the model only when it returns the closed deterministic draft", async () => {
    const generate = vi.fn().mockImplementation(async (input: GroundedModelInput) => ({
      generation: input.draft,
      responseId: "resp_test_1",
    }));
    const result = await service({ name: "test-model", generate })({
      message: "What is the studio price?",
      offerHumanFollowUp: false,
    });

    expect(generate).toHaveBeenCalledOnce();
    expect(result.provider).toEqual({ mode: "model", model: "test-model", responseId: "resp_test_1" });
    expect(result.reply.factIds).toContain("fact.price.studio.starting");
  });

  it("never sends restricted requests to the model", async () => {
    const generate = vi.fn();
    const result = await service({ name: "test-model", generate })({
      message: "Send the payment bank account",
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result.provider.mode).toBe("deterministic");
    expect(result.reply.restrictionId).toBe("restricted.payment-account");
  });

  it("never sends conflicted legal claims to the model", async () => {
    const generate = vi.fn();
    const result = await service({ name: "test-model", generate })({
      message: "Is it LDA approved and where is the NOC?",
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result.reply.conflictIds).toContain("conflict.legal.lda-noc");
  });

  it("falls back when the model invents an unsupported number", async () => {
    const generate = vi.fn().mockResolvedValue({
      generation: { message: "Studio apartments start from PKR 75 lakh.", followUp: null },
      responseId: "resp_bad_number",
    });
    const result = await service({ name: "test-model", generate })({
      message: "What is the studio price?",
    });

    expect(result.provider.mode).toBe("deterministic_fallback");
    expect(result.provider.responseId).toBeNull();
    expect(result.reply.message).not.toContain("75");
  });

  it("falls back when the model invents a nonnumeric claim", async () => {
    const generate = vi.fn().mockImplementation(async (input: GroundedModelInput) => ({
      generation: {
        message: `${input.draft.message} Studio apartments include private helicopter transfers.`,
        followUp: input.draft.followUp,
      },
      responseId: "resp_bad_claim",
    }));
    const result = await service({ name: "test-model", generate })({
      message: "What is the studio price?",
      offerHumanFollowUp: false,
    });

    expect(result.provider.mode).toBe("deterministic_fallback");
    expect(result.provider.responseId).toBeNull();
    expect(result.reply.message).not.toContain("helicopter");
  });

  it("falls back when the model introduces a follow-up", async () => {
    const generate = vi.fn().mockImplementation(async (input: GroundedModelInput) => ({
      generation: {
        message: input.draft.message,
        followUp: "Would you like a helicopter transfer?",
      },
      responseId: "resp_bad_follow_up",
    }));
    const result = await service({ name: "test-model", generate })({
      message: "What is the studio price?",
      offerHumanFollowUp: false,
    });

    expect(result.provider.mode).toBe("deterministic_fallback");
    expect(result.reply.followUp).toBeNull();
  });

  it("falls back when the provider fails", async () => {
    const generate = vi.fn().mockRejectedValue(new Error("timeout"));
    const result = await service({ name: "test-model", generate })({
      message: "Where is Aureum located?",
    });

    expect(result.provider.mode).toBe("deterministic_fallback");
    expect(result.reply.disposition).toBe("grounded_answer");
  });

  it("accepts only normalized deterministic wording and follow-up", () => {
    const retrieval = retrieveKnowledge("studio price", { asOf: fixedDate });
    const draft = { message: "Starting from PKR 83 lakh.", followUp: "Would you like the payment plan?" };

    expect(modelGenerationIsGrounded(
      { message: "  Starting from PKR 83 lakh.\n", followUp: "Would you like the payment plan?" },
      retrieval,
      draft,
    )).toBe(true);
    expect(modelGenerationIsGrounded(
      { message: "Starting from PKR 75 lakh.", followUp: draft.followUp },
      retrieval,
      draft,
    )).toBe(false);
    expect(modelGenerationIsGrounded(
      { message: draft.message, followUp: "Would you like a private transfer?" },
      retrieval,
      draft,
    )).toBe(false);
    expect(modelGenerationIsGrounded(
      { message: draft.message, followUp: null },
      retrieval,
      draft,
    )).toBe(false);
  });
});
