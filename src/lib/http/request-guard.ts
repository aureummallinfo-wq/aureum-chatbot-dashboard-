export class HttpRequestGuardError extends Error {
  constructor(
    readonly status: 400 | 403 | 413 | 415,
    readonly code: "invalid_content_type" | "origin_not_allowed" | "payload_too_large",
    message: string,
  ) {
    super(message);
    this.name = "HttpRequestGuardError";
  }
}

function normalizedOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function configuredAllowedOrigins(environment: NodeJS.ProcessEnv = process.env) {
  return [...new Set(
    (environment.CHATBOT_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map(normalizedOrigin)
      .filter((origin): origin is string => Boolean(origin)),
  )];
}

export function assertRequestOriginAllowed(
  request: Request,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const allowedOrigins = configuredAllowedOrigins(environment);
  const suppliedOrigin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();

  if (suppliedOrigin && !allowedOrigins.includes(suppliedOrigin)) {
    throw new HttpRequestGuardError(403, "origin_not_allowed", "This request origin is not allowed.");
  }
  if (!suppliedOrigin && fetchSite === "cross-site") {
    throw new HttpRequestGuardError(403, "origin_not_allowed", "This request origin is not allowed.");
  }
}

export function corsHeadersForRequest(
  request: Request,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const suppliedOrigin = request.headers.get("origin");
  const headers: Record<string, string> = { Vary: "Origin" };
  if (suppliedOrigin && configuredAllowedOrigins(environment).includes(suppliedOrigin)) {
    headers["Access-Control-Allow-Origin"] = suppliedOrigin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, DELETE, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    headers["Access-Control-Max-Age"] = "600";
  }
  return headers;
}

export async function readJsonRequest(
  request: Request,
  options: {
    maxBytes: number;
    requireAllowedOrigin?: boolean;
    environment?: NodeJS.ProcessEnv;
  },
) {
  const environment = options.environment ?? process.env;
  if (options.requireAllowedOrigin) assertRequestOriginAllowed(request, environment);

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new HttpRequestGuardError(415, "invalid_content_type", "The request must use application/json.");
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
    throw new HttpRequestGuardError(413, "payload_too_large", "The request body is too large.");
  }

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > options.maxBytes) {
    throw new HttpRequestGuardError(413, "payload_too_large", "The request body is too large.");
  }
  return JSON.parse(text) as unknown;
}
