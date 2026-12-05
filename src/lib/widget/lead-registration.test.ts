import { afterEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  parseWidgetRegistration, widgetRegistrationProof, WidgetSessionConfigError,
} from "./lead-registration";

const key = "pk_" + "a".repeat(32);
const nonce = randomBytes(32).toString("base64url");
const auth = "s".repeat(64);
const original = process.env.AUTH_SECRET;

afterEach(() => {
  if (original === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = original;
});

describe("widget lead intake", () => {
  it("requires a name, Pakistani mobile number, and explicit consent", () => {
    const base = { workspaceKey: key, registrationNonce: nonce, name: "Aureum Visitor", phone: "03001234567", consent: true };
    const { registration } = parseWidgetRegistration(base, new Date("2026-12-03T09:00:00.000Z"));
    expect(registration.phone).toBe("+923001234567");
    expect(registration.interest).toBe("general");
    expect(registration.consent.acceptedAt).toBe("2026-12-03T09:00:00.000Z");
    expect(() => parseWidgetRegistration({ ...base, name: " " })).toThrow();
    expect(() => parseWidgetRegistration({ ...base, phone: "1234567" })).toThrow();
    expect(() => parseWidgetRegistration({ ...base, consent: false })).toThrow();
    expect(() => parseWidgetRegistration({ ...base, acceptedAt: "2020-01-01T00:00:00Z" })).toThrow();
  });

  it("derives a stable workspace-scoped secret and hashes nonce/phone without storing either raw", () => {
    const registration = parseWidgetRegistration({
      workspaceKey: key, registrationNonce: nonce, name: "Visitor", phone: "+923001234567", consent: true,
    }).registration;
    const first = widgetRegistrationProof({ workspaceId: "workspace-a", registrationNonce: nonce, registration, rateKey: "203.0.113.1" }, auth);
    const retry = widgetRegistrationProof({ workspaceId: "workspace-a", registrationNonce: nonce, registration, rateKey: "203.0.113.1" }, auth);
    const otherWorkspace = widgetRegistrationProof({ workspaceId: "workspace-b", registrationNonce: nonce, registration }, auth);
    expect(first).toEqual(retry);
    expect(first.sessionToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.sessionToken).not.toBe(otherWorkspace.sessionToken);
    expect(first.nonceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.phoneHash).not.toContain("3001234567");
    expect(first.sessionTokenHash).not.toBe(first.sessionToken);
  });

  it("fails closed for weak server secret and malformed nonce", () => {
    delete process.env.AUTH_SECRET;
    expect(() => widgetRegistrationProof({
      workspaceId: "workspace", registrationNonce: nonce,
      registration: parseWidgetRegistration({ workspaceKey: key, registrationNonce: nonce, name: "Visitor", phone: "03001234567", consent: true }).registration,
    })).toThrow(WidgetSessionConfigError);
    const registration = parseWidgetRegistration({ workspaceKey: key, registrationNonce: nonce, name: "Visitor", phone: "03001234567", consent: true }).registration;
    expect(() => widgetRegistrationProof({ workspaceId: "workspace", registrationNonce: "a".repeat(42) + "!", registration }, auth)).toThrow();
  });
});


