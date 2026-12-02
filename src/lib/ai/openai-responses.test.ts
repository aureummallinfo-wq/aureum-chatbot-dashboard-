import { describe, expect, it, vi } from "vitest";
import { createOpenAIResponsesModel, openAIModelFromEnvironment } from "@/lib/ai/openai-responses";

const input = {
  query: "What is the studio price?",
  language: "en" as const,
  facts: [{ id: "fact.price.studio.starting", approvedWording: "Studio prices start from PKR 83 lakh." }],
  draft: { message: "Studio prices start from PKR 83 lakh.", followUp: null },
};

describe("OpenAI Responses adapter", () => {
  it("sends a non-stored, structured server-side request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: "resp_123",
          output: [
            {
              type: "message",
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({ message: "Studio prices start from PKR 83 lakh.", followUp: null }),
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const model = createOpenAIResponsesModel({
      apiKey: "server-secret",
      model: "configured-model",
      fetchImpl,
    });

    const result = await model.generate(input);
    const [, request] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(request.body));

    expect(result.responseId).toBe("resp_123");
    expect(request.headers).toMatchObject({ Authorization: "Bearer server-secret" });
    expect(body.store).toBe(false);
    expect(body.model).toBe("configured-model");
    expect(body.text.format.type).toBe("json_schema");
    expect(body.text.format.strict).toBe(true);
  });

  it("stays disabled until both server environment values exist", () => {
    expect(openAIModelFromEnvironment({ NODE_ENV: "test" })).toBeNull();
    expect(openAIModelFromEnvironment({ NODE_ENV: "test", OPENAI_API_KEY: "key" })).toBeNull();
    expect(openAIModelFromEnvironment({ NODE_ENV: "test", OPENAI_API_KEY: "key", OPENAI_MODEL: "model" })?.name).toBe("model");
  });
});
