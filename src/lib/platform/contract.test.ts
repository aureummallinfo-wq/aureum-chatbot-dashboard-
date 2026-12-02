import { describe, expect, it } from "vitest";
import {
  ALLOWED_LEAD_TRANSITIONS,
  CHANNEL_RELEASE_STATE,
  CONSENT_VERSION,
  EventEnvelopeSchema,
  PLATFORM_CONTRACT_VERSION,
  PRODUCT_CONTRACT,
  RegistrationSchema,
  departmentForInterest,
  normalizePhone,
  registrationIdentity,
} from "@/lib/platform/contract";

const validRegistration = {
  contractVersion: PLATFORM_CONTRACT_VERSION,
  channel: "website",
  name: "Amina Khan",
  phone: "0300 1234567",
  email: "",
  interest: "residential",
  consent: {
    accepted: true,
    version: CONSENT_VERSION,
    acceptedAt: "2026-11-26T12:00:00.000Z",
  },
};

describe("Platform contract", () => {
  it("keeps website active and future channels planned", () => {
    expect(CHANNEL_RELEASE_STATE).toEqual({
      website: "active",
      whatsapp: "planned",
      messenger: "planned",
      instagram: "planned",
    });
    expect(PRODUCT_CONTRACT.replyMode).toBe("ai_only");
  });

  it("accepts a consented registration with optional email", () => {
    const result = RegistrationSchema.parse(validRegistration);
    expect(result.phone).toBe("+923001234567");
    expect(result.email).toBe("");
    expect(departmentForInterest(result.interest)).toBe("Sales");
  });

  it("rejects registration without consent", () => {
    const result = RegistrationSchema.safeParse({
      ...validRegistration,
      consent: { ...validRegistration.consent, accepted: false },
    });
    expect(result.success).toBe(false);
  });

  it("normalizes Pakistani phone formats", () => {
    expect(normalizePhone("0092 300-1234567")).toBe("+923001234567");
    expect(normalizePhone("0300 1234567")).toBe("+923001234567");
    expect(normalizePhone("923001234567")).toBe("+923001234567");
    expect(registrationIdentity({ phone: "+923001234567" })).toBe("phone:+923001234567");
  });

  it("routes interests to the right department", () => {
    expect(departmentForInterest("residential")).toBe("Sales");
    expect(departmentForInterest("commercial")).toBe("Sales");
    expect(departmentForInterest("general")).toBe("Concierge");
  });

  it("blocks reopening a closed lead", () => {
    expect(ALLOWED_LEAD_TRANSITIONS.closed).toEqual([]);
    expect(ALLOWED_LEAD_TRANSITIONS.new).toContain("active");
  });

  it("validates an event envelope", () => {
    const result = EventEnvelopeSchema.safeParse({
      contractVersion: PLATFORM_CONTRACT_VERSION,
      eventId: "b8650d2e-5a94-4ec9-ae22-1fc260e7820e",
      eventType: "lead.registered",
      occurredAt: "2026-11-26T12:00:00.000Z",
      correlationId: "d2d6e962-b3df-4a30-8ad9-ef6d798d7d93",
      conversationId: "a998794b-bd9e-4138-bac1-040724307985",
      channel: "messenger",
      sequence: 1,
      idempotencyKey: "messenger:lead:123456",
      payload: { leadState: "new" },
    });
    expect(result.success).toBe(true);
  });
});

