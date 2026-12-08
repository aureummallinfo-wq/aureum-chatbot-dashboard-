import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureKnowledgeTablesOnce, searchChunks } from "@/lib/knowledge/db";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "./chat-context";

vi.mock("@/lib/knowledge/db", () => ({
  ensureKnowledgeTablesOnce: vi.fn(),
  searchChunks: vi.fn(),
}));

const workspace = {
  id: "workspace-1",
  name: "Aureum",
  widget_bot_name: "Concierge",
  widget_system_prompt: "Use approved workspace facts.",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ensureKnowledgeTablesOnce).mockResolvedValue();
  vi.mocked(searchChunks).mockResolvedValue([]);
});

describe("shared widget answer context", () => {
  it("scopes knowledge retrieval and composes the live custom prompt", async () => {
    vi.mocked(searchChunks).mockResolvedValue([
      { id: "chunk-1", content: "Studio 426 sq ft" },
      { id: "chunk-2", content: "Starting price subject to confirmation" },
    ] as never);

    const context = await buildWidgetAnswerContext(workspace, "Studio details");
    expect(searchChunks).toHaveBeenCalledWith("workspace-1", "Studio details", 3);
    expect(context.promptSource).toBe("custom");
    expect(context.knowledge).toEqual({ status: "matched", matchedChunks: 2 });
    expect(context.factIds).toEqual(["fact.chunk.chunk-1", "fact.chunk.chunk-2"]);
    expect(context.systemPrompt).toContain("Use approved workspace facts.\n\nYour name is Concierge. You work for Aureum.");
    expect(context.systemPrompt).toContain("Relevant knowledge base context:");
    expect(context.systemPrompt).toContain("Studio 426 sq ft");
  });

  it("distinguishes no match from unavailable retrieval while preserving the default widget prompt", async () => {
    const defaultWorkspace = { ...workspace, widget_system_prompt: "" };
    const noMatch = await buildWidgetAnswerContext(defaultWorkspace, "Unknown detail");
    expect(noMatch.promptSource).toBe("default");
    expect(noMatch.knowledge).toEqual({ status: "none", matchedChunks: 0 });
    expect(noMatch.factIds).toEqual([]);
    expect(noMatch.systemPrompt).toContain("You are Concierge, a helpful customer assistant for Aureum.");

    vi.mocked(searchChunks).mockRejectedValueOnce(new Error("private DB connection"));
    const unavailable = await buildWidgetAnswerContext(defaultWorkspace, "Unknown detail");
    expect(unavailable.knowledge).toEqual({ status: "unavailable", matchedChunks: 0 });
    expect(unavailable.factIds).toEqual([]);
    expect(unavailable.systemPrompt).not.toContain("private DB connection");
  });

  it("uses the live widget model name and fallback", () => {
    expect(widgetModelFromEnvironment({ NODE_ENV: "test", OPENAI_MODEL: " configured-model " } as NodeJS.ProcessEnv)).toBe("configured-model");
    expect(widgetModelFromEnvironment({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBe("gpt-4o-mini");
  });
});


