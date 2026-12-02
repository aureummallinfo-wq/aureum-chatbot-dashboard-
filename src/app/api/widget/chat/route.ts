import { z } from "zod";
import {
  getWorkspaceByPublicKey, createConversation, getConversation, getConversationMessages,
  storeMessage, ensureWidgetTablesOnce,
} from "@/lib/widget/db";
import { corsResponse, corsJsonResponse, corsOptionsResponse } from "@/lib/widget/cors";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "@/lib/widget/chat-context";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ChatBodySchema = z.strictObject({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.uuid().nullish(),
  workspaceKey: z.string().regex(/^pk_[A-Za-z0-9_-]{24,128}$/),
  visitorId: z.string().trim().min(3).max(128).regex(/^[A-Za-z0-9_-]+$/),
});

export function OPTIONS() {
  return corsOptionsResponse();
}

function errorJson(status: number, code: string, message: string) {
  return corsJsonResponse({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });
}

function streamEvent(value: unknown) {
  return "data: " + JSON.stringify(value) + "\n\n";
}

export async function POST(request: Request) {
  let input: z.infer<typeof ChatBodySchema>;
  try {
    const body = await readJsonRequest(request, { maxBytes: 4 * 1024 });
    const parsed = ChatBodySchema.safeParse(body);
    if (!parsed.success) return errorJson(400, "invalid_request", "The chat request is invalid.");
    input = parsed.data;
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return errorJson(cause.status, cause.code, cause.message);
    }
    return errorJson(400, "invalid_json", "Request body must be valid JSON.");
  }

  try {
    await ensureWidgetTablesOnce();
    const workspace = await getWorkspaceByPublicKey(input.workspaceKey);
    if (!workspace) return errorJson(404, "invalid_key", "No workspace found for this key.");

    // A public embed key identifies a workspace, not the visitor who owns a turn.
    const existing = input.conversationId
      ? await getConversation(input.conversationId, workspace.id)
      : null;
    if (input.conversationId && (!existing || existing.visitor_id !== input.visitorId)) {
      return errorJson(404, "conversation_not_found", "Conversation not found.");
    }

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) return errorJson(503, "ai_not_configured", "AI provider is not configured.");
    const model = widgetModelFromEnvironment();
    const history = existing ? await getConversationMessages(existing.id, 20) : [];
    const messages = history.map((entry) => ({ role: entry.role, content: entry.content }));
    messages.push({ role: "user" as const, content: input.message });
    const { systemPrompt } = await buildWidgetAnswerContext(workspace, input.message);

    let openaiResponse: Response;
    try {
      openaiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, stream: true, max_tokens: 500,
          messages: [{ role: "system", content: systemPrompt }, ...messages],
        }),
      });
    } catch {
      return errorJson(502, "ai_error", "AI service is unavailable.");
    }
    if (!openaiResponse.ok || !openaiResponse.body) {
      await openaiResponse.body?.cancel().catch(() => {});
      return errorJson(502, "ai_error", "AI service returned an error.");
    }

    // No conversation is created for a missing provider or an upstream failure.
    let conversationId: string;
    try {
      conversationId = existing?.id ?? await createConversation(workspace.id, input.visitorId);
      await storeMessage(conversationId, "user", input.message);
    } catch {
      await openaiResponse.body.cancel().catch(() => {});
      return errorJson(503, "storage_unavailable", "Conversation could not be saved.");
    }

    const reader = openaiResponse.body.getReader();
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let fullResponse = "";
        controller.enqueue(encoder.encode(streamEvent({ type: "meta", conversationId })));
        try {
          let buffer = "";
          while (true) {
            const result = await reader.read();
            if (result.done || cancelled) break;
            buffer += decoder.decode(result.value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith("data: ")) continue;
              const data = trimmed.slice(6);
              if (data === "[DONE]") continue;
              try {
                const parsed = JSON.parse(data) as { choices?: Array<{ delta?: { content?: unknown } }> };
                const delta = parsed.choices?.[0]?.delta?.content;
                if (typeof delta === "string" && delta) {
                  fullResponse += delta;
                  controller.enqueue(encoder.encode(streamEvent({ type: "token", token: delta })));
                }
              } catch {
                // Upstream may include non-JSON status lines.
              }
            }
          }
          if (cancelled) return;
          if (fullResponse) await storeMessage(conversationId, "assistant", fullResponse);
          controller.enqueue(encoder.encode(streamEvent({ type: "done" })));
        } catch {
          if (!cancelled) controller.enqueue(encoder.encode(streamEvent({
            type: "error", message: "The response was interrupted or could not be saved.",
          })));
        } finally {
          if (!cancelled) controller.close();
          reader.releaseLock();
        }
      },
      async cancel() {
        cancelled = true;
        await reader.cancel().catch(() => {});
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
  } catch {
    return errorJson(503, "widget_unavailable", "Chat is temporarily unavailable.");
  }
}
