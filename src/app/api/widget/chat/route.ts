import { getWorkspaceByPublicKey, createConversation, getConversation, getConversationMessages, storeMessage, ensureWidgetTablesOnce } from "@/lib/widget/db";
import { corsResponse, corsJsonResponse, corsOptionsResponse } from "@/lib/widget/cors";
import { ensureKnowledgeTablesOnce, searchChunks } from "@/lib/knowledge/db";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export function OPTIONS() {
  return corsOptionsResponse();
}

function errorJson(status: number, code: string, message: string) {
  return corsJsonResponse({ error: { code, message } }, { status });
}

type ChatBody = {
  message: string;
  conversationId?: string;
  workspaceKey: string;
  visitorId: string;
};

export async function POST(request: Request) {
  let body: ChatBody;
  try {
    body = await request.json();
  } catch {
    return errorJson(400, "invalid_json", "Request body must be valid JSON.");
  }

  const { message, conversationId, workspaceKey, visitorId } = body;

  if (!workspaceKey || typeof workspaceKey !== "string") {
    return errorJson(400, "missing_key", "workspaceKey is required.");
  }
  if (!message || typeof message !== "string" || message.length > 2000) {
    return errorJson(400, "invalid_message", "message is required and must be under 2000 characters.");
  }
  if (!visitorId || typeof visitorId !== "string") {
    return errorJson(400, "missing_visitor", "visitorId is required.");
  }

  await ensureWidgetTablesOnce();
  const workspace = await getWorkspaceByPublicKey(workspaceKey);
  if (!workspace) {
    return errorJson(404, "invalid_key", "No workspace found for this key.");
  }

  let convId = conversationId;
  if (convId) {
    const existing = await getConversation(convId, workspace.id);
    if (!existing) {
      return errorJson(404, "conversation_not_found", "Conversation not found.");
    }
  } else {
    convId = await createConversation(workspace.id, visitorId);
  }

  const history = await getConversationMessages(convId, 20);
  const messages: Array<{ role: string; content: string }> = history.map((m) => ({
    role: m.role,
    content: m.content,
  }));
  messages.push({ role: "user", content: message });

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  if (!apiKey) {
    return errorJson(503, "ai_not_configured", "AI provider is not configured.");
  }

  // Store user message fire-and-forget (don't block stream)
  storeMessage(convId, "user", message).catch(() => {});

  // RAG: search knowledge base for relevant context
  let knowledgeContext = "";
  try {
    await ensureKnowledgeTablesOnce();
    const relevantChunks = await searchChunks(workspace.id, message, 5);
    if (relevantChunks.length > 0) {
      knowledgeContext = "\n\nRelevant knowledge base context:\n" +
        relevantChunks.map((c) => `---\n${c.content}`).join("\n") + "\n---";
    }
  } catch {
    // Knowledge search failed — continue without it
  }

  const customPrompt = workspace.widget_system_prompt?.trim();
  const basePrompt = customPrompt
    ? `${customPrompt}\n\nYour name is ${workspace.widget_bot_name}. You work for ${workspace.name}.`
    : `You are ${workspace.widget_bot_name}, a helpful customer assistant for ${workspace.name}. Be concise, friendly, and helpful. If you don't know the answer, say so honestly.`;

  const systemPrompt = knowledgeContext
    ? `${basePrompt}\n\nUse the following knowledge base information to answer questions accurately. Only use facts from the knowledge base — do not make up information.${knowledgeContext}`
    : basePrompt;

  const openaiBody = JSON.stringify({
    model,
    stream: true,
    max_tokens: 500,
    messages: [
      { role: "system", content: systemPrompt },
      ...messages,
    ],
  });

  const openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: openaiBody,
  });

  if (!openaiResponse.ok || !openaiResponse.body) {
    return errorJson(502, "ai_error", "AI service returned an error.");
  }

  const finalConvId = convId;
  let fullResponse = "";
  const reader = openaiResponse.body.getReader();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      // Send conversation ID as the first event
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "meta", conversationId: finalConvId })}\n\n`));

      let buffer = "";
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data: ")) continue;
            const data = trimmed.slice(6);
            if (data === "[DONE]") continue;

            try {
              const parsed = JSON.parse(data);
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) {
                fullResponse += delta;
                controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "token", token: delta })}\n\n`));
              }
            } catch {
              // skip malformed chunks
            }
          }
        }

        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done" })}\n\n`));
        controller.close();

        // Store assistant message fire-and-forget
        if (fullResponse) {
          storeMessage(finalConvId, "assistant", fullResponse).catch(() => {});
        }
      } catch {
        controller.close();
      }
    },
  });

  return corsResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store",
      Connection: "keep-alive",
    },
  });
}
