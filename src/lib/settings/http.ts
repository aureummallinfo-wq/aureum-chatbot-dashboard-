import { NextResponse } from "next/server";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";

class SettingsInputError extends Error {}

export function settingsJson(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function readSettingsName(request: Request): Promise<string> {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    origin !== new URL(request.url).origin ||
    request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site"
  ) {
    throw new HttpRequestGuardError(
      403,
      "origin_not_allowed",
      "This request origin is not allowed.",
    );
  }

  const body = await readJsonRequest(request, { maxBytes: 1024 });
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, "name") ||
    typeof (body as { name: unknown }).name !== "string"
  ) {
    throw new SettingsInputError("Provide only a name.");
  }

  const name = (body as { name: string }).name.trim();
  const characterCount = Array.from(name).length;
  if (
    characterCount < 2 ||
    characterCount > 80 ||
    /[\u0000-\u001f\u007f]/u.test(name)
  ) {
    throw new SettingsInputError("Name must be between 2 and 80 characters without control characters.");
  }
  return name;
}

export function settingsRequestError(cause: unknown) {
  if (cause instanceof HttpRequestGuardError) {
    return settingsJson({ error: cause.message }, cause.status);
  }
  if (cause instanceof SettingsInputError) {
    return settingsJson({ error: cause.message }, 400);
  }
  if (cause instanceof SyntaxError) {
    return settingsJson({ error: "Invalid JSON request body." }, 400);
  }
  return null;
}
