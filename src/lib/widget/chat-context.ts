import "server-only";
import { ensureKnowledgeTablesOnce, searchChunks } from "@/lib/knowledge/db";

export type WidgetAnswerWorkspace = {
  id: string;
  name: string;
  widget_bot_name: string;
  widget_system_prompt: string | null;
};

export type WidgetKnowledgeStatus = {
  status: "matched" | "none" | "unavailable";
  matchedChunks: number;
};

export function widgetModelFromEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  return environment.OPENAI_MODEL?.trim() || "gpt-4o-mini";
}

/**
 * The live widget and Test Lab preview use the same prompt and workspace knowledge.
 * Retrieval failure keeps the customer answer available but is reported to the
 * preview, so an unavailable index is never mistaken for zero matching chunks.
 */
export async function buildWidgetAnswerContext(
  workspace: WidgetAnswerWorkspace,
  message: string,
): Promise<{
  systemPrompt: string;
  promptSource: "custom" | "default";
  knowledge: WidgetKnowledgeStatus;
  factIds: string[];
}> {
  let knowledgeContext = "";
  let knowledge: WidgetKnowledgeStatus = { status: "none", matchedChunks: 0 };
  let factIds: string[] = [];

  try {
    await ensureKnowledgeTablesOnce();
    const chunks = await searchChunks(workspace.id, message, 3);
    if (chunks.length > 0) {
      knowledge = { status: "matched", matchedChunks: chunks.length };
      factIds = chunks.map((chunk) => `fact.chunk.${chunk.id}`);
      knowledgeContext = "\n\nRelevant knowledge base context:\n" +
        chunks.map((chunk) => `---\n${chunk.content}`).join("\n") + "\n---";
    }
  } catch {
    knowledge = { status: "unavailable", matchedChunks: 0 };
  }

  const customPrompt = workspace.widget_system_prompt?.trim();
  const promptSource = customPrompt ? "custom" : "default";
  const basePrompt = customPrompt
    ? `${customPrompt}\n\nYour name is ${workspace.widget_bot_name}. You work for ${workspace.name}.`
    : `You are ${workspace.widget_bot_name}, a helpful customer assistant for ${workspace.name}. Be concise, friendly, and helpful. If you don't know the answer, say so honestly.`;

  return {
    systemPrompt: knowledgeContext
      ? `${basePrompt}\n\nUse the following knowledge base information to answer questions accurately. Only use facts from the knowledge base - do not make up information.${knowledgeContext}`
      : basePrompt,
    promptSource,
    knowledge,
    factIds,
  };
}


