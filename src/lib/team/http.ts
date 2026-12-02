import { NextResponse } from "next/server";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import type { InvitationRole } from "./invitations";

class TeamInputError extends Error {}

export function teamJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function assertTeamOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin || request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site") {
    throw new HttpRequestGuardError(403, "origin_not_allowed", "This request origin is not allowed.");
  }
}

export function isUuid(value: string) {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
}

async function readObject(request: Request, keys: string[]) {
  assertTeamOrigin(request);
  const body = await readJsonRequest(request, { maxBytes: 1024 });
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TeamInputError("Invalid request body.");
  const object = body as Record<string, unknown>;
  if (Object.keys(object).length !== keys.length || keys.some((key) => !Object.hasOwn(object, key))) {
    throw new TeamInputError("Provide only the required fields.");
  }
  return object;
}

export async function readInviteInput(request: Request): Promise<{ email: string; role: InvitationRole }> {
  const body = await readObject(request, ["email", "role"]);
  if (typeof body.email !== "string" || typeof body.role !== "string") {
    throw new TeamInputError("Provide a valid email and role.");
  }
  const email = body.email.trim().toLowerCase();
  if (email.length < 5 || email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new TeamInputError("Enter a valid email address.");
  }
  if (body.role !== "admin" && body.role !== "member") {
    throw new TeamInputError("Choose Admin or Member.");
  }
  return { email, role: body.role };
}

export async function readRoleInput(request: Request): Promise<InvitationRole> {
  const body = await readObject(request, ["role"]);
  if (body.role !== "admin" && body.role !== "member") {
    throw new TeamInputError("Choose Admin or Member.");
  }
  return body.role;
}

export function teamRequestError(cause: unknown) {
  if (cause instanceof HttpRequestGuardError) return teamJson({ error: cause.message }, cause.status);
  if (cause instanceof TeamInputError) return teamJson({ error: cause.message }, 400);
  if (cause instanceof SyntaxError) return teamJson({ error: "Invalid JSON request body." }, 400);
  return null;
}
