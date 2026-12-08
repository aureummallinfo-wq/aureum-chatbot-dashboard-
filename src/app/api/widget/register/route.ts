import { z } from "zod";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { assertWidgetLeadOrigin, widgetLeadJson, widgetLeadOptions } from "@/lib/widget/lead-cors";
import {
  WidgetRegistrationConflictError, WidgetRegistrationRateLimitError, WidgetSessionConfigError,
} from "@/lib/widget/lead-registration";
import { registerWidgetLead } from "@/lib/widget/registration-service";
import { AgentDeploymentUnavailableError } from "@/lib/agents/runtime";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export function OPTIONS(request: Request) { return widgetLeadOptions(request); }

export async function POST(request: Request) {
  try {
    assertWidgetLeadOrigin(request);
    const body = await readJsonRequest(request, { maxBytes: 2048 });
    const result = await registerWidgetLead(request, body);
    if (!result) return widgetLeadJson(request, { error: { code: "invalid_key", message: "Workspace not found." } }, 404);
    return widgetLeadJson(request, result, 201);
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) {
      return widgetLeadJson(request, { error: { code: cause.code, message: cause.message } }, cause.status);
    }
    if (cause instanceof SyntaxError || cause instanceof z.ZodError) {
      return widgetLeadJson(request, { error: { code: "invalid_request", message: "Enter your name, interest, Pakistani mobile number, and accept contact consent." } }, 400);
    }
    if (cause instanceof WidgetRegistrationConflictError) {
      return widgetLeadJson(request, { error: { code: "registration_conflict", message: "This registration cannot be resumed. Start a new chat." } }, 409);
    }
    if (cause instanceof WidgetRegistrationRateLimitError) {
      return widgetLeadJson(request, { error: { code: "registration_limited", message: "Please try again later." } }, 429);
    }
    if (cause instanceof WidgetSessionConfigError) {
      return widgetLeadJson(request, { error: { code: "registration_unavailable", message: "Chat registration is temporarily unavailable." } }, 503);
    }
    if (cause instanceof AgentDeploymentUnavailableError) {
      return widgetLeadJson(request, { error: { code: "agent_not_deployed", message: "The website assistant is not deployed." } }, 503);
    }
    console.error("widget_registration_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return widgetLeadJson(request, { error: { code: "registration_unavailable", message: "Chat registration is temporarily unavailable." } }, 503);
  }
}


