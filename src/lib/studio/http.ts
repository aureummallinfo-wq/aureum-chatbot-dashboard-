import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { HttpRequestGuardError } from "@/lib/http/request-guard";
import { StudioAuthorizationError } from "@/lib/studio/auth";
import { StudioConflictError, StudioValidationError } from "@/lib/studio/service";
import { FlowValidationError } from "@/lib/flows/compiler";

export function studioResponse(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function studioLimit(request: Request, fallback = 50, maximum = 100) {
  const value = Number(new URL(request.url).searchParams.get("limit") ?? fallback);
  return Number.isInteger(value) && value >= 1 && value <= maximum ? value : fallback;
}

export function studioErrorResponse(error: unknown) {
  if (error instanceof StudioAuthorizationError) {
    return studioResponse({ error: { code: error.code, message: error.message } }, error.status);
  }
  if (error instanceof HttpRequestGuardError) {
    return studioResponse({ error: { code: error.code, message: error.message } }, error.status);
  }
  if (error instanceof SyntaxError || error instanceof ZodError || error instanceof StudioValidationError) {
    return studioResponse({ error: { code: "invalid_studio_request", message: "The Studio request is invalid." } }, 400);
  }
  if (error instanceof StudioConflictError) {
    return studioResponse({ error: { code: error.message, message: "The Studio resource changed or cannot complete this transition." } }, 409);
  }
  if (error instanceof FlowValidationError) {
    return studioResponse({ error: { code: "flow_validation_failed", message: error.message, validation: error.report } }, 422);
  }
  console.error("studio_request_failed", { error: error instanceof Error ? error.name : "unknown" });
  return studioResponse({ error: { code: "studio_unavailable", message: "AI Studio is temporarily unavailable." } }, 503);
}
