import "server-only";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import {
  CONSENT_VERSION,
  PLATFORM_CONTRACT_VERSION,
  InterestSchema,
  normalizePhone,
  type Registration,
} from "@/lib/platform/contract";
import { hashSessionToken } from "@/lib/sessions/service";

const NONCE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const WORKSPACE_KEY_PATTERN = /^pk_[A-Za-z0-9_-]{24,128}$/;

export const WidgetRegistrationInputSchema = z.strictObject({
  workspaceKey: z.string().regex(WORKSPACE_KEY_PATTERN),
  registrationNonce: z.string().regex(NONCE_PATTERN),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(11).max(24),
  email: z.union([z.literal(""), z.email().max(160)]).optional(),
  interest: InterestSchema.default("general"),
  consent: z.literal(true),
});

export class WidgetRegistrationRateLimitError extends Error {
  constructor() { super("Registration capacity exceeded."); this.name = "WidgetRegistrationRateLimitError"; }
}
export class WidgetRegistrationConflictError extends Error {
  constructor() { super("This registration cannot be resumed. Start a new chat."); this.name = "WidgetRegistrationConflictError"; }
}
export class WidgetSessionConfigError extends Error {
  constructor() { super("Widget session configuration is unavailable."); this.name = "WidgetSessionConfigError"; }
}

export function parseWidgetRegistration(raw: unknown, now = new Date()) {
  const input = WidgetRegistrationInputSchema.parse(raw);
  const phone = normalizePhone(input.phone);
  if (!/^\+923\d{9}$/.test(phone)) {
    throw new z.ZodError([{ code: "custom", path: ["phone"], message: "Enter a Pakistani mobile number." }]);
  }
  const registration: Registration = {
    contractVersion: PLATFORM_CONTRACT_VERSION,
    channel: "website",
    name: input.name,
    phone,
    email: input.email ?? "",
    interest: input.interest,
    consent: { accepted: true, version: CONSENT_VERSION, acceptedAt: now.toISOString() },
  };
  return { input, registration };
}

export function widgetSessionSecret(environment: NodeJS.ProcessEnv = process.env) {
  const value = environment.CHATBOT_WIDGET_SESSION_SECRET?.trim() || environment.AUTH_SECRET?.trim();
  if (!value || Buffer.byteLength(value, "utf8") < 32) throw new WidgetSessionConfigError();
  return value;
}

function hmac(secret: string, label: string, value: string) {
  return createHmac("sha256", secret).update(label, "utf8").update("\0", "utf8").update(value, "utf8").digest("hex");
}

export function widgetRegistrationProof(input: {
  workspaceId: string;
  registrationNonce: string;
  registration: Registration;
  rateKey?: string | null;
}, secret = widgetSessionSecret()) {
  const rawNonce = Buffer.from(input.registrationNonce, "base64url");
  if (rawNonce.length !== 32 || rawNonce.toString("base64url") !== input.registrationNonce) {
    throw new WidgetRegistrationConflictError();
  }
  const sessionToken = createHmac("sha256", secret)
    .update("aureum-widget-session-v1\0", "utf8")
    .update(input.workspaceId, "utf8").update("\0", "utf8")
    .update(input.registrationNonce, "utf8")
    .digest("base64url");
  const fingerprint = JSON.stringify({
    name: input.registration.name,
    phone: input.registration.phone,
    email: input.registration.email,
    interest: input.registration.interest,
    consentVersion: input.registration.consent.version,
  });
  return {
    sessionToken,
    sessionTokenHash: hashSessionToken(sessionToken),
    nonceHash: createHash("sha256").update(rawNonce).digest("hex"),
    registrationFingerprint: hmac(secret, "aureum-widget-registration-v1", fingerprint),
    phoneHash: hmac(secret, "aureum-widget-phone-rate-v1", input.registration.phone),
    rateKeyHash: input.rateKey ? hmac(secret, "aureum-widget-client-rate-v1", input.rateKey) : null,
  };
}


