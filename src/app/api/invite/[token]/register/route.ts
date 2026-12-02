import { NextResponse } from "next/server";
import { getIdentitySession, createSession } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import {
  acceptInvitationForNewUser,
  getInvitationByToken,
} from "@/lib/team/invitations";

type Context = { params: Promise<{ token: string }> };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function validInput(body: unknown): body is { name: string; email: string; password: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const fields = Object.keys(body);
  if (fields.length !== 3 || !["name", "email", "password"].every((key) => Object.hasOwn(body, key)))
    return false;
  const input = body as Record<string, unknown>;
  if (typeof input.name !== "string" || typeof input.email !== "string" || typeof input.password !== "string")
    return false;
  const name = input.name.trim();
  const email = input.email.trim();
  const password = input.password;
  return (
    Array.from(name).length >= 2 && Array.from(name).length <= 80 &&
    !/[\u0000-\u001f\u007f]/u.test(name) &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) &&
    password.length >= 8 && password.length <= 128 &&
    /[a-zA-Z]/u.test(password) && /[0-9]/u.test(password) &&
    /[^a-zA-Z0-9]/u.test(password)
  );
}

export async function POST(request: Request, { params }: Context) {
  const origin = request.headers.get("origin");
  if (
    !origin || origin !== new URL(request.url).origin ||
    request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site"
  ) return json({ error: "This request origin is not allowed." }, 403);

  if (await getIdentitySession()) {
    return json({ error: "You are already signed in. Accept the invitation with your account." }, 409);
  }

  let body: unknown;
  try {
    body = await readJsonRequest(request, { maxBytes: 2048 });
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return json({ error: error.message }, error.status);
    if (error instanceof SyntaxError) return json({ error: "Invalid JSON request body." }, 400);
    return json({ error: "Could not read the request." }, 400);
  }
  if (!validInput(body)) {
    return json({ error: "Provide a valid name, email, and password (8-128 characters with a letter, number, and symbol)." }, 400);
  }

  const { token } = await params;
  const email = body.email.trim().toLowerCase();

  try {
    const preview = await getInvitationByToken(token);
    if (!preview || preview.invitation.status !== "pending")
      return json({ error: "This invitation is no longer available." }, 410);
    if (preview.invitation.email.toLowerCase() !== email)
      return json({ error: "Use the email address invited to this workspace." }, 403);

    const passwordHash = await hashPassword(body.password);
    const result = await acceptInvitationForNewUser(token, {
      name: body.name.trim(),
      email,
      passwordHash,
    });
    if (!result.ok) {
      if (result.reason === "email_mismatch") return json({ error: "Use the email address invited to this workspace." }, 403);
      if (result.reason === "account_exists" || result.reason === "already_member")
        return json({ error: "An account already uses this email. Sign in to accept the invitation." }, 409);
      return json({ error: "This invitation is no longer available." }, 410);
    }
    await createSession(result.userId, result.role, result.workspaceId);
    return json({ workspaceId: result.workspaceId });
  } catch {
    return json({ error: "Invitation registration is temporarily unavailable." }, 503);
  }
}
