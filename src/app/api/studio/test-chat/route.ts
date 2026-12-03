import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import {
  buildWidgetAnswerContext,
  widgetAnswerAccepted,
  widgetKnowledgeFallback,
  widgetModelFromEnvironment,
  WidgetLocaleSchema,
  type WidgetAnswerWorkspace,
} from "@/lib/widget/chat-context";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const PreviewRequestSchema = z.object({
  message: z.string().trim().min(1).max(2_000),
  locale: WidgetLocaleSchema.default("en"),
}).strict();

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function error(status: number, code: string, message: string) {
  return json({ error: { code, message } }, status);
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || request.headers.get("sec-fetch-site") === "cross-site") return false;
  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    return originUrl.origin === requestUrl.origin && originUrl.host === host;
  } catch {
    return false;
  }
}

async function workspaceForPreview(workspaceId: string): Promise<WidgetAnswerWorkspace | null> {
  const rows = (await getSqlExecutor().query(
    `SELECT id, name, widget_bot_name, widget_system_prompt
     FROM chatbot_workspaces WHERE id = $1 LIMIT 1`,
    [workspaceId],
  )) as WidgetAnswerWorkspace[];
  return rows[0] ?? null;
}

async function boundedProviderJson(response: Response): Promise<unknown> {
  if (!response.body) throw new Error("Missing provider response body.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > 128 * 1024) throw new Error("Provider response too large.");
      chunks.push(result.value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const combined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(combined)) as unknown;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return error(401, "authentication_required", "Sign in to test your workspace.");
  }
  if (!sameOrigin(request)) {
    return error(403, "origin_not_allowed", "The test request must come from this dashboard.");
  }

  let input: z.infer<typeof PreviewRequestSchema>;
  try {
    const body = await readJsonRequest(request, { maxBytes: 8_192 });
    input = PreviewRequestSchema.parse(body);
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return error(cause.status, cause.code, cause.message);
    }
    if (cause instanceof ZodError || cause instanceof SyntaxError) {
      return error(400, "invalid_request", "Enter one message of 1 to 2,000 characters.");
    }
    return error(400, "invalid_request", "The test request is invalid.");
  }

  const started = performance.now();
  let workspace: WidgetAnswerWorkspace | null;
  let context: Awaited<ReturnType<typeof buildWidgetAnswerContext>>;
  try {
    workspace = await workspaceForPreview(session.workspaceId);
    if (!workspace) return error(404, "workspace_not_found", "Workspace not found.");
    context = await buildWidgetAnswerContext(workspace, input.message, input.locale);
  } catch (cause) {
    console.error("test_lab_context_failed", { error: cause instanceof Error ? cause.name : "unknown" });
    return error(503, "preview_unavailable", "The widget configuration could not be loaded.");
  }

  if (context.knowledge.status !== "matched") {
    return json({
      mode: "widget_preview",
      reply: widgetKnowledgeFallback(input.locale, context.knowledge.status),
      elapsedMs: Math.round(performance.now() - started),
      model: null,
      answerMode: context.knowledge.status === "none" ? "knowledge_gap" : "knowledge_unavailable",
      locale: input.locale,
      promptSource: context.promptSource,
      knowledge: context.knowledge,
    });
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return error(503, "provider_unconfigured", "The widget AI provider is not configured.");

  const model = widgetModelFromEnvironment();
  let reply: string;
  try {
    const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        stream: false,
        max_tokens: 500,
        messages: [
          { role: "system", content: context.systemPrompt },
          { role: "user", content: input.message },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    });
    if (!upstream.ok) {
      await upstream.body?.cancel().catch(() => {});
      return error(502, "provider_failed", "The widget AI provider could not complete this test.");
    }
    const payload: unknown = await boundedProviderJson(upstream);
    const parsed = z.object({
      choices: z.array(z.object({
        message: z.object({ content: z.string().nullable() }),
      })).min(1),
    }).safeParse(payload);
    reply = parsed.success ? parsed.data.choices[0].message.content?.trim() ?? "" : "";
    if (!reply) return error(502, "provider_failed", "The widget AI provider returned no reply.");
  } catch (cause) {
    console.error("test_lab_provider_failed", { error: cause instanceof Error ? cause.name : "unknown" });
    return error(502, "provider_failed", "The widget AI provider could not complete this test.");
  }

  const accepted = widgetAnswerAccepted(reply, context.evidenceText ?? "", input.locale);
  return json({
    mode: "widget_preview",
    reply: accepted ? reply : widgetKnowledgeFallback(input.locale, "none"),
    elapsedMs: Math.round(performance.now() - started),
    model,
    answerMode: accepted ? "model" : "policy_fallback",
    locale: input.locale,
    promptSource: context.promptSource,
    knowledge: context.knowledge,
  });
}
