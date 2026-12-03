import { NextResponse } from "next/server";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import type { WorkspaceTokenScope } from "./service";

class TokenInputError extends Error {}

export function tokenJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Session-cookie mutations require a literal same-origin browser Origin. */
export function assertTokenOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin || request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site") {
    throw new HttpRequestGuardError(403, "origin_not_allowed", "This request origin is not allowed.");
  }
}

export function isTokenId(value: string) {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
}

function parseExpiry(value: unknown) {
  if (typeof value !== "string" || value.length > 35 || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) {
    throw new TokenInputError("Choose a valid UTC expiration date.");
  }
  const time = Date.parse(value);
  const now = Date.now();
  if (!Number.isFinite(time) || time <= now + 10 * 60_000 || time > now + 365 * 24 * 60 * 60_000) {
    throw new TokenInputError("Expiration must be between 10 minutes and 365 days from now.");
  }
  return new Date(time).toISOString();
}

async function readObject(request: Request, keys: string[]) {
  assertTokenOrigin(request);
  const body = await readJsonRequest(request, { maxBytes: 1024 });
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TokenInputError("Invalid request body.");
  const object = body as Record<string, unknown>;
  if (Object.keys(object).length !== keys.length || keys.some((key) => !Object.hasOwn(object, key))) {
    throw new TokenInputError("Provide only the required fields.");
  }
  return object;
}

export async function readCreateTokenInput(request: Request): Promise<{
  name: string; scope: WorkspaceTokenScope; expiresAt: string;
}> {
  const body = await readObject(request, ["name", "scope", "expiresAt"]);
  if (typeof body.name !== "string") throw new TokenInputError("Enter a token name.");
  const name = body.name.trim();
  if (name.length < 2 || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new TokenInputError("Token name must be 2 to 80 characters.");
  }
  if (body.scope !== "analytics:read") {
    throw new TokenInputError("Choose the analytics read scope.");
  }
  return { name, scope: body.scope, expiresAt: parseExpiry(body.expiresAt) };
}

export async function readRotateTokenInput(request: Request) {
  const body = await readObject(request, ["expiresAt"]);
  return parseExpiry(body.expiresAt);
}

export function tokenRequestError(cause: unknown) {
  if (cause instanceof HttpRequestGuardError) return tokenJson({ error: cause.message }, cause.status);
  if (cause instanceof TokenInputError) return tokenJson({ error: cause.message }, 400);
  if (cause instanceof SyntaxError) return tokenJson({ error: "Invalid JSON request body." }, 400);
  return null;
}
