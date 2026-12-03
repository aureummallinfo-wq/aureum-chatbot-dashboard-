import { z } from "zod";

export const PLATFORM_CONTRACT_VERSION = "aureum-platform-contract-2026-11-26.v1" as const;
export const CONSENT_VERSION = "aureum-chat-consent-2026-11-26.v1" as const;

export const CHANNELS = ["website", "whatsapp", "messenger", "instagram"] as const;
export const ChannelSchema = z.enum(CHANNELS);
export type Channel = z.infer<typeof ChannelSchema>;

export const CHANNEL_RELEASE_STATE: Record<Channel, "active" | "planned"> = {
  website: "active",
  whatsapp: "planned",
  messenger: "planned",
  instagram: "planned",
};

export const PLATFORM_LEVELS = [
  {
    id: "channels",
    name: "Channels",
    responsibility: "Website widget and messaging adapters for customer entry",
  },
  {
    id: "ai",
    name: "AI Engine",
    responsibility: "Knowledge retrieval, conversation logic, and response generation",
  },
  {
    id: "operations",
    name: "Operations",
    responsibility: "Lead capture, CRM sync, analytics, and conversation history",
  },
] as const;

export const INTERESTS = [
  "residential",
  "commercial",
  "site_visit",
  "general",
] as const;

export const InterestSchema = z.enum(INTERESTS);
export type Interest = z.infer<typeof InterestSchema>;

export const DEPARTMENTS = [
  "Sales",
  "Concierge",
] as const;

export const DepartmentSchema = z.enum(DEPARTMENTS);
export type Department = z.infer<typeof DepartmentSchema>;

export function departmentForInterest(interest: Interest): Department {
  if (["residential", "commercial", "site_visit"].includes(interest)) {
    return "Sales";
  }
  return "Concierge";
}

export function normalizePhone(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (compact.startsWith("00")) return `+${compact.slice(2)}`;
  if (/^03\d{9}$/.test(compact)) return `+92${compact.slice(1)}`;
  if (/^92\d{10}$/.test(compact)) return `+${compact}`;
  return compact;
}

const OptionalEmailSchema = z
  .union([z.literal(""), z.email().max(160)])
  .optional()
  .transform((value) => value ?? "");

export const RegistrationSchema = z.object({
  contractVersion: z.literal(PLATFORM_CONTRACT_VERSION),
  channel: ChannelSchema,
  name: z.string().trim().min(2).max(80),
  phone: z
    .string()
    .trim()
    .min(7)
    .max(30)
    .transform(normalizePhone)
    .refine((value) => /^\+?[1-9]\d{6,14}$/.test(value), "Please enter a valid phone number."),
  email: OptionalEmailSchema,
  interest: InterestSchema,
  consent: z.object({
    accepted: z.literal(true),
    version: z.literal(CONSENT_VERSION),
    acceptedAt: z.iso.datetime(),
  }),
});

export type Registration = z.infer<typeof RegistrationSchema>;

export function registrationIdentity(input: Pick<Registration, "phone">) {
  return `phone:${input.phone}`;
}

export const EVENT_TYPES = [
  "lead.registered",
  "lead.qualified",
  "message.received",
  "session.expired",
  "sales.follow_up_requested",
  "site_visit.requested",
  "conversation.closed",
] as const;

export const EventEnvelopeSchema = z.object({
  contractVersion: z.literal(PLATFORM_CONTRACT_VERSION),
  eventId: z.uuid(),
  eventType: z.enum(EVENT_TYPES),
  occurredAt: z.iso.datetime(),
  correlationId: z.uuid(),
  conversationId: z.uuid(),
  channel: ChannelSchema,
  sequence: z.number().int().positive(),
  idempotencyKey: z.string().trim().min(8).max(190),
  payload: z.record(z.string(), z.unknown()),
});

export type EventEnvelope = z.infer<typeof EventEnvelopeSchema>;

export const LEAD_STATES = ["new", "active", "closed"] as const;

export const ASSIGNMENT_STATES = ["unassigned", "assigned"] as const;

export const ALLOWED_LEAD_TRANSITIONS: Record<(typeof LEAD_STATES)[number], readonly (typeof LEAD_STATES)[number][]> = {
  new: ["active", "closed"],
  active: ["closed"],
  closed: [],
};

export const RETENTION_POLICY = {
  conversationMonths: 12,
  logDays: 30,
} as const;

export const PRODUCT_CONTRACT = {
  version: PLATFORM_CONTRACT_VERSION,
  replyMode: "ai_only",
  activePublicChannel: "website",
  channels: CHANNEL_RELEASE_STATE,
  emailRequired: false,
  phoneRequired: true,
  consentRequired: true,
  initialLeadState: "new",
  initialAssignmentState: "unassigned",
  retention: RETENTION_POLICY,
} as const;

