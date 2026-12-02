import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AnswerRequestSchema, createAnswerService } from "@/lib/ai/answer-service";
import { difyGroundedAnswerModelFromEnvironment } from "@/lib/dify/grounded-model";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";

export const dynamic = "force-dynamic";

function response(status: number, body: unknown) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function localRequestAllowed(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  return process.env.NODE_ENV === "development"
    && originUrl.protocol === "http:"
    && ["127.0.0.1", "localhost"].includes(originUrl.hostname)
    && originUrl.host === host
    && request.headers.get("sec-fetch-site") !== "cross-site";
}

function privateEngineRequested() {
  const value = process.env.DIFY_ENABLED?.trim().toLowerCase();
  return value === "true";
}

function privateEngineRequestUser() {
  return `aureum:test-lab:${crypto.randomUUID()}`;
}

export async function POST(request: Request) {
  if (!localRequestAllowed(request)) {
    return response(404, { error: { code: "test_lab_unavailable", message: "Local test chat is unavailable here." } });
  }

  try {
    const input = AnswerRequestSchema.parse(await readJsonRequest(request, { maxBytes: 8_192 }));
    if (input.channel !== "website") {
      return response(409, { error: { code: "channel_not_active", message: "Only website chat is available for local testing." } });
    }

    const started = performance.now();
    const usePrivateEngine = privateEngineRequested();
    const result = await createAnswerService({
      model: usePrivateEngine
        ? difyGroundedAnswerModelFromEnvironment({ user: privateEngineRequestUser() })
        : null,
    })(input);
    return response(200, {
      mode: usePrivateEngine ? "private_engine" : "local_simulation",
      elapsedMs: Math.round(performance.now() - started),
      ...result,
    });
  } catch (error) {
    if (error instanceof HttpRequestGuardError) {
      return response(error.status, { error: { code: error.code, message: error.message } });
    }
    if (error instanceof SyntaxError || error instanceof ZodError) {
      return response(400, { error: { code: "invalid_request", message: "Enter a message of 1 to 2,000 characters." } });
    }
    console.error("local_test_chat_failed", { error: error instanceof Error ? error.name : "unknown" });
    return response(500, { error: { code: "test_chat_failed", message: "The local test could not complete." } });
  }
}
