import "server-only";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getCurrentWorkspaceMembership } from "./db";
import type { SessionPayload } from "./definitions";

const secretKey = process.env.AUTH_SECRET;
const encodedKey = new TextEncoder().encode(secretKey);

export async function encrypt(payload: SessionPayload) {
  return new SignJWT({ ...payload, expiresAt: payload.expiresAt.toISOString() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(encodedKey);
}

export async function decrypt(
  session: string | undefined = "",
): Promise<SessionPayload | undefined> {
  try {
    const { payload } = await jwtVerify(session, encodedKey, {
      algorithms: ["HS256"],
    });
    if (typeof payload.userId !== "string" || typeof payload.workspaceId !== "string") {
      return undefined;
    }
    return {
      userId: payload.userId,
      role: typeof payload.role === "string" ? payload.role : "",
      workspaceId: payload.workspaceId,
      expiresAt: new Date(payload.expiresAt as string),
    };
  } catch {
    return undefined;
  }
}

export async function createSession(userId: string, role: string, workspaceId: string) {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const session = await encrypt({ userId, role, workspaceId, expiresAt });
  const cookieStore = await cookies();

  cookieStore.set("session", session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    sameSite: "lax",
    path: "/",
  });
}

/**
 * Verifies only the signed identity. Use solely for account recovery,
 * invitation acceptance, and workspace selection when the current workspace
 * membership may have been revoked. Never authorize workspace data with this.
 */
export async function getIdentitySession(): Promise<SessionPayload | undefined> {
  const cookieStore = await cookies();
  const session = cookieStore.get("session")?.value;
  if (!session) return undefined;
  return decrypt(session);
}

/**
 * A signed workspace ID and role can outlive a membership change. Every
 * dashboard request therefore resolves the current membership from the DB.
 */
export const getSession = cache(async function getSession(): Promise<SessionPayload | undefined> {
  const identity = await getIdentitySession();
  if (!identity?.workspaceId) return undefined;

  // A database failure must fail closed; callers must not fall back to JWT claims.
  const membership = await getCurrentWorkspaceMembership(identity.userId, identity.workspaceId);
  if (!membership) return undefined;
  return { ...identity, role: membership.role, workspaceId: membership.workspaceId };
});

export async function deleteSession() {
  const cookieStore = await cookies();
  cookieStore.delete("session");
}
