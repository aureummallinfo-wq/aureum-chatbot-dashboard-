import { describe, expect, it, vi } from "vitest";
import type { GroundedModelInput } from "@/lib/ai/answer-service";
import {
  createDifyGroundedAnswerModel,
  DIFY_GROUNDED_MODEL_NAME,
  DifyGroundedModelError,
  parseDifyGroundedGeneration,
} from "@/lib/dify/grounded-model";

const input: GroundedModelInput = {
  query: "What is the studio starting price?",
  language: "en",
  facts: [{ id: "price-studio", approvedWording: "Studio apartments start from PKR 8,307,000." }],
  draft: { message: "Studio apartments start from PKR 8,307,000.", followUp: null },
};

function response(answer: string) {
  return {
    event: "message" as const,
    task_id: "task-1",
    id: "message-1",
    message_id: "message-1",
    conversation_id: "conversation-1",
    mode: "advanced-chat",
    answer,
    metadata: {},
    created_at: 1_796_000_000,
  };
}

describe("Dify grounded answer model", () => {
  it("sends only approved context inputs and parses plain JSON", async () => {
    const sendChatMessage = vi.fn().mockResolvedValue(response(JSON.stringify({
      message: "Studio apartments start from PKR 8,307,000.",
      followUp: null,
    })));
    const model = createDifyGroundedAnswerModel({ client: { sendChatMessage }, user: "aureum:test-lab" });

    const generated = await model.generate(input);
    expect(generated).toEqual({
      generation: {
        message: "Studio apartments start from PKR 8,307,000.",
        followUp: null,
      },
      responseId: null,
    });
    expect(model.name).toBe(DIFY_GROUNDED_MODEL_NAME);
    expect(sendChatMessage).toHaveBeenCalledWith({
      query: input.query,
      user: "aureum:test-lab",
      inputs: {
        language: "en",
        approved_facts: JSON.stringify(input.facts),
        draft: JSON.stringify(input.draft),
      },
    });
    expect(generated).not.toMatchObject({ responseId: "message-1" });
  });

  it("accepts one fenced JSON object", () => {
    expect(parseDifyGroundedGeneration(`\`\`\`json
{"message":"A grounded answer.","followUp":"Would you like the payment plan?"}
\`\`\``)).toEqual({
      message: "A grounded answer.",
      followUp: "Would you like the payment plan?",
    });
  });

  it("rejects narrative around otherwise valid JSON", () => {
    expect(() => parseDifyGroundedGeneration(
      'Here is the answer: {"message":"A grounded answer.","followUp":null}',
    )).toThrowError(expect.objectContaining({ code: "invalid_output" }));
  });

  it("rejects output that violates the model generation contract", () => {
    expect(() => parseDifyGroundedGeneration('{"message":"x","followUp":null}'))
      .toThrowError(expect.objectContaining({ code: "invalid_output" }));
  });

  it("rejects unapproved output fields", () => {
    expect(() => parseDifyGroundedGeneration(
      '{"message":"A grounded answer.","followUp":null,"debug":"not allowed"}',
    )).toThrowError(expect.objectContaining({ code: "invalid_output" }));
  });

  it("rejects an oversized upstream answer before parsing", () => {
    expect(() => parseDifyGroundedGeneration("x".repeat(4_097)))
      .toThrowError(expect.objectContaining({ code: "invalid_output" }));
  });

  it("rejects a paused workflow response", async () => {
    const sendChatMessage = vi.fn().mockResolvedValue({
      ...response(""),
      event: "workflow_paused" as const,
      workflow_run_id: "run-1",
      data: {},
    });
    const model = createDifyGroundedAnswerModel({ client: { sendChatMessage }, user: "aureum:test-lab" });

    const generated = model.generate(input);
    await expect(generated).rejects.toBeInstanceOf(DifyGroundedModelError);
    await expect(generated).rejects.toMatchObject({ code: "paused" });
  });

  it("never includes malformed upstream content in its safe error", () => {
    const upstream = "sensitive-upstream-content";
    try {
      parseDifyGroundedGeneration(upstream);
      throw new Error("Expected parsing to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(DifyGroundedModelError);
      expect(String(error)).not.toContain(upstream);
    }
  });
});
