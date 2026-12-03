import { z } from "zod";

export const LEAD_QUALIFICATION_VERSION =
  "aureum-lead-qualification-2026-12-03.v1" as const;
export const LEAD_QUALIFICATION_DISCLOSURE_VERSION =
  "aureum-lead-qualification-disclosure-2026-12-03.v1" as const;
export const LEAD_QUALIFICATION_RULE_VERSION =
  "aureum-lead-score-2026-12-03.v1" as const;

export const QualificationQuestionSchema = z.enum([
  "intent", "budgetBand", "timeline", "contactPreference",
]);
export const QualificationIntentSchema = z.enum([
  "residential", "commercial", "investment", "site_visit", "general",
]);
export const QualificationBudgetBandSchema = z.enum([
  "under_10m", "10m_25m", "25m_50m", "50m_plus", "undisclosed",
]);
export const QualificationTimelineSchema = z.enum([
  "now_3m", "3_6m", "6_12m", "exploring",
]);
export const QualificationContactPreferenceSchema = z.enum([
  "phone", "whatsapp", "email",
]);
export const QualificationLanguageSchema = z.enum(["en", "ur", "ur-Latn"]);
export const QualificationStageSchema = z.enum([
  "new", "engaged", "qualified", "sales_ready",
]);

export const QualificationProfileSchema = z.object({
  intent: QualificationIntentSchema,
  budgetBand: QualificationBudgetBandSchema,
  timeline: QualificationTimelineSchema,
  contactPreference: QualificationContactPreferenceSchema,
  preferredLanguage: QualificationLanguageSchema,
}).strict();

const actionBase = {
  requestId: z.uuid(),
  preferredLanguage: QualificationLanguageSchema,
};
export const WidgetQualificationActionSchema = z.union([
  z.object({
    ...actionBase,
    action: z.literal("accept_disclosure"),
    disclosureVersion: z.literal(LEAD_QUALIFICATION_DISCLOSURE_VERSION),
  }).strict(),
  z.object({
    ...actionBase, action: z.literal("answer"), question: z.literal("intent"),
    answer: QualificationIntentSchema,
  }).strict(),
  z.object({
    ...actionBase, action: z.literal("answer"), question: z.literal("budgetBand"),
    answer: QualificationBudgetBandSchema,
  }).strict(),
  z.object({
    ...actionBase, action: z.literal("answer"), question: z.literal("timeline"),
    answer: QualificationTimelineSchema,
  }).strict(),
  z.object({
    ...actionBase, action: z.literal("answer"), question: z.literal("contactPreference"),
    answer: QualificationContactPreferenceSchema,
  }).strict(),
]);

export const QualificationSettingsInputSchema = z.object({
  enabled: z.boolean(),
  salesReadyThreshold: z.number().int().min(60).max(90),
}).strict();
export const QualificationSettingsSchema = QualificationSettingsInputSchema;

export const PublicQualificationStateSchema = z.object({
  qualificationVersion: z.literal(LEAD_QUALIFICATION_VERSION),
  status: z.enum(["disabled", "not_started", "collecting", "completed"]),
  disclosure: z.object({
    version: z.literal(LEAD_QUALIFICATION_DISCLOSURE_VERSION),
    accepted: z.boolean(),
  }).strict(),
  questions: z.tuple([
    z.literal("intent"), z.literal("budgetBand"),
    z.literal("timeline"), z.literal("contactPreference"),
  ]),
  answeredQuestions: z.array(QualificationQuestionSchema).max(4),
  availableContactPreferences: z.array(QualificationContactPreferenceSchema),
  nextStep: z.union([z.literal("disclosure"), QualificationQuestionSchema, z.null()]),
}).strict();

export const LeadQualifiedEventPayloadSchema = z.object({
  chatbotWorkspaceId: z.uuid(),
  qualificationVersion: z.literal(LEAD_QUALIFICATION_VERSION),
  ruleVersion: z.literal(LEAD_QUALIFICATION_RULE_VERSION),
  completedAt: z.iso.datetime(),
  salesReadyThreshold: z.number().int().min(60).max(90),
  score: z.number().int().min(0).max(100),
  stage: QualificationStageSchema,
  disclosure: z.object({
    version: z.literal(LEAD_QUALIFICATION_DISCLOSURE_VERSION),
    acceptedAt: z.iso.datetime(),
  }).strict(),
  profile: QualificationProfileSchema,
}).strict();

export const QUALIFICATION_QUESTIONS = [
  "intent", "budgetBand", "timeline", "contactPreference",
] as const;
export type QualificationQuestion = z.infer<typeof QualificationQuestionSchema>;
export type QualificationIntent = z.infer<typeof QualificationIntentSchema>;
export type QualificationBudgetBand = z.infer<typeof QualificationBudgetBandSchema>;
export type QualificationTimeline = z.infer<typeof QualificationTimelineSchema>;
export type QualificationContactPreference = z.infer<typeof QualificationContactPreferenceSchema>;
export type QualificationLanguage = z.infer<typeof QualificationLanguageSchema>;
export type QualificationStage = z.infer<typeof QualificationStageSchema>;
export type QualificationProfile = z.infer<typeof QualificationProfileSchema>;
export type WidgetQualificationAction = z.infer<typeof WidgetQualificationActionSchema>;
export type QualificationSettings = z.infer<typeof QualificationSettingsSchema>;
export type PublicQualificationState = z.infer<typeof PublicQualificationStateSchema>;
export type LeadQualifiedEventPayload = z.infer<typeof LeadQualifiedEventPayloadSchema>;
