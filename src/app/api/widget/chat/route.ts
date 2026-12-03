import { z } from "zod";
import {
  getWorkspaceByPublicKey, getConversationMessages, storeMessage, ensureWidgetTablesOnce,
} from "@/lib/widget/db";
import { assertWidgetLeadOrigin, widgetLeadHeaders, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import { claimWidgetTurn, verifiedWidgetSession, widgetBearer } from "@/lib/widget/session-auth";
import { buildWidgetAnswerContext, widgetModelFromEnvironment } from "@/lib/widget/chat-context";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ChatBodySchema = z.strictObject({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.uuid(),
  workspaceKey: z.string().regex(/^pk_[A-Za-z0-9_-]{24,128}$/),
});

export function OPTIONS(request: Request) {
  return widgetLeadOptions(request);
}

function errorJson(request: Request, status: number, code: string, message: string) {
  const response = widgetLeadJson(request, { error: { code, message } }, status);
  if (code === "cooldown") response.headers.set("Retry-After", "3");
  return response;
}

function streamEvent(value: unknown) {
  return "data: " + JSON.stringify(value) + "\n\n";
}

export async function POST(request: Request) {
  let input: z.infer<typeof ChatBodySchema>;
  try {
    assertWidgetLeadOrigin(request);
    const body = await readJsonRequest(request, { maxBytes: 4 * 1024 });
    const parsed = ChatBodySchema.safeParse(body);
    if (!parsed.success) return errorJson(request, 400, "invalid_request", "The chat request is invalid.");
    input = parsed.data;
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return errorJson(request, cause.status, cause.code, cause.message);
    }
    return errorJson(request, 400, "invalid_json", "Request body must be valid JSON.");
  }

  try {
    await ensureWidgetTablesOnce();
    const workspace = await getWorkspaceByPublicKey(input.workspaceKey);
    if (!workspace) return errorJson(request, 404, "invalid_key", "No workspace found for this key.");

    // The public key identifies a workspace, while the bearer proves this
    // visitor registered a lead for this exact workspace and conversation.
    const token = widgetBearer(request);
    if (!token) return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    const session = await verifiedWidgetSession({
      workspaceKey: input.workspaceKey, conversationId: input.conversationId, sessionToken: token,
    });
    if (!session || session.workspace_id !== workspace.id) {
      return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
    }
    if (Number(session.chat_turn_count) >= 40) {
      return errorJson(request, 429, "turn_limit", "This chat has reached its message limit.");
    }
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) return errorJson(request, 503, "ai_not_configured", "AI provider is not configured.");
    const claimed = await claimWidgetTurn({
      workspaceId: workspace.id, conversationId: session.id, sessionToken: token,
    });
    if (!claimed) {
      const current = await verifiedWidgetSession({
        workspaceKey: input.workspaceKey, conversationId: input.conversationId, sessionToken: token,
      });
      if (!current || current.workspace_id !== workspace.id) {
        return errorJson(request, 401, "session_not_found", "Chat session is unavailable.");
      }
      if (Number(current.chat_turn_count) >= 40) {
        return errorJson(request, 429, "turn_limit", "This chat has reached its message limit.");
      }
      return errorJson(request, 429, "cooldown", "Please wait a few seconds before sending another message.");
    }
    const model = widgetModelFromEnvironment();
    const history = await getConversationMessages(session.id, 20);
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
      return errorJson(request, 502, "ai_error", "AI service is unavailable.");
    }
    if (!openaiResponse.ok || !openaiResponse.body) {
      await openaiResponse.body?.cancel().catch(() => {});
      return errorJson(request, 502, "ai_error", "AI service returned an error.");
    }

    // The bounded turn was claimed before model work; only now persist content.
    const conversationId = session.id;
    try {
      await storeMessage(conversationId, "user", input.message);
    } catch {
      await openaiResponse.body.cancel().catch(() => {});
      return errorJson(request, 503, "storage_unavailable", "Conversation could not be saved.");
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

    const headers = widgetLeadHeaders(request);
    headers.set("Content-Type", "text/event-stream");
    headers.set("Cache-Control", "no-cache, no-store");
    headers.set("Connection", "keep-alive");
    return new Response(stream, { status: 200, headers });
  } catch {
    return errorJson(request, 503, "widget_unavailable", "Chat is temporarily unavailable.");
  }
}
