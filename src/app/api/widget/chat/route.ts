import { z } from "zod";
import {
  getWorkspaceByPublicKey, getRecentConversationMessages, storeMessage, ensureWidgetTablesOnce,
} from "@/lib/widget/db";
import { assertWidgetLeadOrigin, widgetLeadHeaders, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import { claimWidgetTurn, verifiedWidgetSession, widgetBearer } from "@/lib/widget/session-auth";
import {
  buildWidgetAnswerContext, widgetAnswerAccepted, widgetKnowledgeFallback,
  widgetModelFromEnvironment, WidgetLocaleSchema,
} from "@/lib/widget/chat-context";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const ChatBodySchema = z.strictObject({
  message: z.string().trim().min(1).max(2000),
  conversationId: z.uuid(),
  workspaceKey: z.string().regex(/^pk_[A-Za-z0-9_-]{24,128}$/),
  locale: WidgetLocaleSchema.default("en"),
});

const ProviderReplySchema = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string().nullable() }),
  })).min(1),
});
const MAX_PROVIDER_BYTES = 128 * 1024;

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

async function readProviderReply(response: Response) {
  if (!response.body) throw new Error("Provider response missing body.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_PROVIDER_BYTES) throw new Error("Provider response too large.");
      body += decoder.decode(result.value, { stream: true });
    }
    body += decoder.decode();
    const parsed = ProviderReplySchema.parse(JSON.parse(body));
    return parsed.choices[0].message.content?.trim() ?? "";
  } catch (cause) {
    await reader.cancel().catch(() => {});
    throw cause;
  } finally {
    reader.releaseLock();
  }
}

function replyStream(request: Request, conversationId: string, reply: string) {
  const headers = widgetLeadHeaders(request);
  headers.set("Content-Type", "text/event-stream");
  headers.set("Cache-Control", "no-cache, no-store");
  headers.set("Connection", "keep-alive");
  return new Response(
    streamEvent({ type: "meta", conversationId }) +
    streamEvent({ type: "token", token: reply }) +
    streamEvent({ type: "done" }),
    { status: 200, headers },
  );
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

    const context = await buildWidgetAnswerContext(workspace, input.message, input.locale);
    const needsProvider = context.knowledge.status === "matched";
    const apiKey = needsProvider ? process.env.OPENAI_API_KEY?.trim() : null;
    if (needsProvider && !apiKey) {
      return errorJson(request, 503, "ai_not_configured", "AI provider is not configured.");
    }

    let reply = widgetKnowledgeFallback(input.locale,
      context.knowledge.status === "none" ? "none" : "unavailable");

    if (needsProvider && apiKey) {
      let history: Awaited<ReturnType<typeof getRecentConversationMessages>>;
      try {
        history = await getRecentConversationMessages(session.id, 20);
      } catch {
        return errorJson(request, 503, "storage_unavailable", "Conversation could not be loaded.");
      }
      let upstream: Response;
      try {
        upstream = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: widgetModelFromEnvironment(), stream: false, max_tokens: 500,
            messages: [
              { role: "system", content: context.systemPrompt },
              ...history.map((entry) => ({ role: entry.role, content: entry.content })),
              { role: "user", content: input.message },
            ],
          }),
          cache: "no-store",
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
        });
      } catch {
        return errorJson(request, 502, "ai_error", "AI service is unavailable.");
      }
      if (!upstream.ok) {
        await upstream.body?.cancel().catch(() => {});
        return errorJson(request, 502, "ai_error", "AI service returned an error.");
      }
      try {
        const candidate = await readProviderReply(upstream);
        // Processed workspace chunks are evidence, not editorially approved facts.
        // This conservative screen cannot prove every nonnumeric claim.
        reply = widgetAnswerAccepted(candidate, context.evidenceText ?? "", input.locale)
          ? candidate : widgetKnowledgeFallback(input.locale, "none");
      } catch {
        return errorJson(request, 502, "ai_error", "AI service returned an invalid response.");
      }
    }

    // No customer-visible token is emitted until both messages are persisted.
    try {
      await storeMessage(session.id, "user", input.message);
      await storeMessage(session.id, "assistant", reply);
    } catch {
      return errorJson(request, 503, "storage_unavailable", "Conversation could not be saved.");
    }

    return replyStream(request, session.id, reply);
  } catch {
    return errorJson(request, 503, "widget_unavailable", "Chat is temporarily unavailable.");
  }
}
