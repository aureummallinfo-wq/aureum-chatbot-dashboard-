import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "./chat-context";
import { createWidgetAnswerService } from "./widget-answer-service";

vi.mock("./chat-context", () => ({
  buildWidgetAnswerContext: vi.fn(),
  widgetModelFromEnvironment: vi.fn(),
}));

const workspace = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Aureum",
  widget_bot_name: "Concierge",
  widget_system_prompt: "Use the approved workspace knowledge.",
};
const originalApiKey = process.env.OPENAI_API_KEY;
const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  process.env.OPENAI_API_KEY = "sk-test";
  vi.mocked(widgetModelFromEnvironment).mockReturnValue("gpt-test");
  vi.mocked(buildWidgetAnswerContext).mockResolvedValue({
    systemPrompt: "Only answer from this uploaded fact: Studio 426 sq ft.",
    promptSource: "custom",
    knowledge: { status: "matched", matchedChunks: 1 },
    factIds: ["fact.chunk.11111111-1111-4111-8111-111111111111"],
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  if (originalApiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalApiKey;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("widget answer service", () => {
  it("retrieves workspace knowledge and sends it to OpenAI Chat Completions", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      id: "chatcmpl-test",
      choices: [{ message: { content: "The studio is 426 sq ft." } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));

    const answer = await createWidgetAnswerService(workspace)({
      message: "How large is the studio?",
      channel: "website",
      offerHumanFollowUp: true,
    });

    expect(buildWidgetAnswerContext).toHaveBeenCalledWith(
      workspace,
      "How large is the studio?",
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer sk-test",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: "gpt-test",
      max_tokens: 400,
      messages: [
        { role: "system", content: "Only answer from this uploaded fact: Studio 426 sq ft." },
        { role: "user", content: "How large is the studio?" },
      ],
    });
    expect(answer.reply.message).toBe("The studio is 426 sq ft.");
    expect(answer.reply.factIds).toEqual([
      "fact.chunk.11111111-1111-4111-8111-111111111111",
    ]);
    expect(answer.provider).toEqual({
      mode: "model",
      model: "gpt-test",
      responseId: "chatcmpl-test",
    });
  });

  it("uses the deterministic handoff without querying knowledge when no API key exists", async () => {
    delete process.env.OPENAI_API_KEY;

    const answer = await createWidgetAnswerService(workspace)({
      message: "Please help me",
      channel: "whatsapp",
      offerHumanFollowUp: false,
    });

    expect(buildWidgetAnswerContext).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(answer.channel).toBe("whatsapp");
    expect(answer.provider.mode).toBe("deterministic");
    expect(answer.reply.requiresHumanConfirmation).toBe(true);
  });

  it("falls back safely when the model request fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("network unavailable"));

    const answer = await createWidgetAnswerService(workspace)({
      message: "Tell me about the studio",
      channel: "website",
      offerHumanFollowUp: true,
    });

    expect(answer.provider.mode).toBe("deterministic");
    expect(answer.reply.requiresHumanConfirmation).toBe(true);
    expect(console.error).toHaveBeenCalledWith("widget_openai_error", {
      error: "TypeError",
    });
  });
});

