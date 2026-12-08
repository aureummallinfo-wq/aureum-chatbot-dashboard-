import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "./chat-context";
import { streamWidgetResponse } from "./streaming";

vi.mock("./chat-context", () => ({
  buildWidgetAnswerContext: vi.fn(),
  widgetModelFromEnvironment: vi.fn(),
}));

const workspace = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Aureum",
  widget_bot_name: "Concierge",
  widget_system_prompt: "Use approved workspace knowledge.",
};
const originalApiKey = process.env.OPENAI_API_KEY;

beforeEach(() => {
  process.env.OPENAI_API_KEY = "sk-test";
  vi.mocked(widgetModelFromEnvironment).mockReturnValue("gpt-test");
  vi.mocked(buildWidgetAnswerContext).mockResolvedValue({
    systemPrompt: "Studio is 426 sq ft.",
    promptSource: "custom",
    knowledge: { status: "matched", matchedChunks: 1 },
    factIds: ["fact.chunk.11111111-1111-4111-8111-111111111111"],
  });
});

afterEach(() => {
  if (originalApiKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = originalApiKey;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("streamWidgetResponse", () => {
  it("streams tokens and returns the same grounded envelope for persistence", async () => {
    const body = [
      `data: ${JSON.stringify({ id: "chatcmpl-test", choices: [{ delta: { content: "Studio" } }] })}`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: " is 426 sq ft." } }] })}`,
      "data: [DONE]",
      "",
    ].join("\n");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    })));

    const tokens: string[] = [];
    const done = vi.fn();
    const answer = await streamWidgetResponse(workspace, {
      message: "How large is the studio?",
      channel: "website",
      offerHumanFollowUp: true,
    }, {
      onToken: (token) => tokens.push(token),
      onDone: done,
      onError: vi.fn(),
    });

    expect(tokens.join("")).toBe("Studio is 426 sq ft.");
    expect(answer.reply.message).toBe("Studio is 426 sq ft.");
    expect(answer.reply.factIds).toHaveLength(1);
    expect(answer.provider).toMatchObject({ mode: "model", model: "gpt-test", responseId: "chatcmpl-test" });
    expect(done).toHaveBeenCalledWith(answer);
  });
});

