import "server-only";
import { configuredAllowedOrigins, HttpRequestGuardError } from "@/lib/http/request-guard";

export function assertWidgetLeadOrigin(request: Request, environment: NodeJS.ProcessEnv = process.env) {
  const origin = request.headers.get("origin");
  if (!origin || !configuredAllowedOrigins(environment).includes(origin)
    || request.headers.get("sec-fetch-site")?.toLowerCase() === "none") {
    throw new HttpRequestGuardError(403, "origin_not_allowed", "This widget origin is not allowed.");
  }
  return origin;
}

export function widgetLeadHeaders(request: Request, environment: NodeJS.ProcessEnv = process.env) {
  const headers = new Headers({ Vary: "Origin", "Cache-Control": "no-store" });
  const origin = request.headers.get("origin");
  if (origin && configuredAllowedOrigins(environment).includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  return headers;
}

export function widgetLeadJson(request: Request, body: unknown, status = 200) {
  const headers = widgetLeadHeaders(request);
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(body), { status, headers });
}

export function widgetLeadOptions(request: Request) {
  try {
    assertWidgetLeadOrigin(request);
    return new Response(null, { status: 204, headers: widgetLeadHeaders(request) });
  } catch {
    return widgetLeadJson(request, { error: { code: "origin_not_allowed", message: "This widget origin is not allowed." } }, 403);
  }
}
