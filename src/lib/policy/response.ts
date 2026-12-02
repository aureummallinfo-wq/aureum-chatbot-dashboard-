import { z } from "zod";
import { knowledgeRelease } from "@/lib/knowledge/release";
import type { RetrievalResult } from "@/lib/retrieval";

export const RESPONSE_POLICY_VERSION = "aureum-response-policy-2026-11-26.v1" as const;

export const ResponseLanguageSchema = z.enum(["en", "roman-urdu", "urdu"]);
export type ResponseLanguage = z.infer<typeof ResponseLanguageSchema>;

export const ReplyDispositionSchema = z.enum([
  "grounded_answer",
  "human_confirmation",
  "clarification",
]);

export const LeadActionSchema = z.enum([
  "none",
  "offer_sales_follow_up",
  "offer_site_visit",
  "route_customer_care",
  "route_accounts_review",
]);

export const SafetyFlagSchema = z.enum([
  "conflicted_information",
  "live_inventory_required",
  "final_quote_required",
  "payment_details_restricted",
  "investment_claim_restricted",
  "possession_confirmation_required",
  "parking_confirmation_required",
  "knowledge_gap",
]);

export const StructuredReplySchema = z
  .object({
    policyVersion: z.literal(RESPONSE_POLICY_VERSION),
    knowledgeReleaseId: z.string().min(3),
    language: ResponseLanguageSchema,
    disposition: ReplyDispositionSchema,
    message: z.string().trim().min(2).max(700),
    followUp: z.string().trim().min(2).max(180).nullable(),
    factIds: z.array(z.string().regex(/^fact\./)).max(3),
    conflictIds: z.array(z.string().regex(/^conflict\./)).max(3),
    restrictionId: z.string().regex(/^restricted\./).nullable(),
    requiresHumanConfirmation: z.boolean(),
    leadAction: LeadActionSchema,
    safetyFlags: z.array(SafetyFlagSchema).max(3),
  })
  .superRefine((reply, context) => {
    if (/\bas an ai\b/i.test(`${reply.message} ${reply.followUp ?? ""}`)) {
      context.addIssue({
        code: "custom",
        path: ["message"],
        message: "Customer replies must not use AI-disclosure filler.",
      });
    }

    if ((reply.followUp?.match(/[?؟]/g) ?? []).length > 1) {
      context.addIssue({
        code: "custom",
        path: ["followUp"],
        message: "Only one follow-up question is allowed.",
      });
    }

    if (reply.disposition === "grounded_answer" && reply.factIds.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["factIds"],
        message: "A grounded answer must cite at least one approved fact ID.",
      });
    }

    if (reply.requiresHumanConfirmation && reply.disposition !== "human_confirmation") {
      context.addIssue({
        code: "custom",
        path: ["disposition"],
        message: "Human-confirmed replies must use the human_confirmation disposition.",
      });
    }
  });

export type StructuredReply = z.infer<typeof StructuredReplySchema>;

const ROMAN_URDU_MARKERS = new Set([
  "aap", "ap", "hai", "hain", "ka", "ke", "ki", "kya", "mein", "mujhe", "qeemat", "batao",
  "chahiye", "kitna", "kahan", "karna", "karain", "hota", "hogi",
]);

const RESTRICTION_COPY: Record<string, {
  flag: z.infer<typeof SafetyFlagSchema>;
  action: z.infer<typeof LeadActionSchema>;
  en: string;
  romanUrdu: string;
  urdu: string;
}> = {
  "restricted.live-availability": {
    flag: "live_inventory_required",
    action: "offer_sales_follow_up",
    en: "Live unit availability changes frequently, so the sales team needs to confirm the current inventory.",
    romanUrdu: "Live unit availability change hoti rehti hai, is liye current inventory sales team confirm karegi.",
    urdu: "یونٹس کی موجودہ دستیابی بدلتی رہتی ہے، اس لیے سیلز ٹیم تازہ انوینٹری کی تصدیق کرے گی۔",
  },
  "restricted.final-quote": {
    flag: "final_quote_required",
    action: "offer_sales_follow_up",
    en: "I can share approved starting prices, but the final price or discount requires a sales-confirmed quotation.",
    romanUrdu: "Main approved starting price share kar sakta hoon, lekin final price ya discount sales-confirmed quotation se milega.",
    urdu: "میں منظور شدہ ابتدائی قیمت بتا سکتا ہوں، لیکن حتمی قیمت یا رعایت سیلز کی تصدیق شدہ کوٹیشن سے ملے گی۔",
  },
  "restricted.payment-account": {
    flag: "payment_details_restricted",
    action: "route_accounts_review",
    en: "For your security, payment account details are only shared through an authorized Aureum representative after verification.",
    romanUrdu: "Aap ki security ke liye payment account details verification ke baad authorized Aureum representative share karta hai.",
    urdu: "آپ کی حفاظت کے لیے ادائیگی کے اکاؤنٹ کی تفصیل تصدیق کے بعد صرف مجاز Aureum نمائندہ فراہم کرتا ہے۔",
  },
  "restricted.investment-return": {
    flag: "investment_claim_restricted",
    action: "offer_sales_follow_up",
    en: "Aureum does not promise a guaranteed investment return in this chat. An authorized representative can discuss the documented investment details.",
    romanUrdu: "Is chat mein guaranteed investment return ka wada nahi kiya jata. Authorized representative documented investment details discuss kar sakta hai.",
    urdu: "اس چیٹ میں یقینی سرمایہ کاری منافع کا وعدہ نہیں کیا جاتا۔ مجاز نمائندہ دستاویزی سرمایہ کاری کی تفصیل بتا سکتا ہے۔",
  },
  "restricted.possession": {
    flag: "possession_confirmation_required",
    action: "offer_sales_follow_up",
    en: "The possession or handover date requires confirmation from the authorized sales team against the current documents.",
    romanUrdu: "Possession ya handover date current documents ke mutabiq authorized sales team confirm karegi.",
    urdu: "قبضہ یا حوالگی کی تاریخ موجودہ دستاویزات کے مطابق مجاز سیلز ٹیم تصدیق کرے گی۔",
  },
  "restricted.parking-allocation": {
    flag: "parking_confirmation_required",
    action: "offer_sales_follow_up",
    en: "Parking is available on Basement 1, Basement 2, and Ground Floor, but unit-specific allocation requires sales confirmation.",
    romanUrdu: "Parking Basement 1, Basement 2 aur Ground Floor par hai, lekin unit-specific allocation sales team confirm karegi.",
    urdu: "پارکنگ بیسمنٹ 1، بیسمنٹ 2 اور گراؤنڈ فلور پر ہے، لیکن مخصوص یونٹ کی الاٹمنٹ سیلز ٹیم تصدیق کرے گی۔",
  },
};

const FOLLOW_UP_COPY = {
  en: "Would you like an authorized team member to contact you?",
  "roman-urdu": "Kya aap authorized team member se rabta chahte hain?",
  urdu: "کیا آپ مجاز ٹیم کے نمائندے سے رابطہ چاہتے ہیں؟",
} as const;

const CLARIFICATION_COPY = {
  en: "Please tell me whether you need apartment, commercial, payment-plan, or site-visit information.",
  "roman-urdu": "Please batayein aap ko apartment, commercial, payment plan ya site visit ki information chahiye?",
  urdu: "براہ کرم بتائیں آپ کو اپارٹمنٹ، کمرشل، ادائیگی پلان یا سائٹ وزٹ کی معلومات چاہیے؟",
} as const;

const CONFLICT_COPY = {
  en: "That detail has conflicting source information, so I cannot confirm it as a fact yet.",
  "roman-urdu": "Is detail ke sources mein conflict hai, is liye main abhi isay confirmed fact nahi keh sakta.",
  urdu: "اس تفصیل کے ذرائع میں اختلاف ہے، اس لیے میں ابھی اسے تصدیق شدہ حقیقت نہیں کہہ سکتا۔",
} as const;

const OPERATIONAL_COPY = {
  complaint: {
    action: "route_customer_care",
    en: "I can route your concern to Customer Care for proper review.",
    "roman-urdu": "Main aap ka concern proper review ke liye Customer Care ko route kar sakta hoon.",
    urdu: "میں آپ کی شکایت مناسب جائزے کے لیے کسٹمر کیئر کو بھیج سکتا ہوں۔",
  },
  payment_or_refund: {
    action: "route_accounts_review",
    en: "Payment and refund concerns require review by the authorized Accounts team.",
    "roman-urdu": "Payment aur refund concerns authorized Accounts team review karegi.",
    urdu: "ادائیگی اور رقم کی واپسی کے معاملات کا جائزہ مجاز اکاؤنٹس ٹیم لے گی۔",
  },
  site_visit: {
    action: "offer_site_visit",
    en: "I can record a site-visit request; the appointment is confirmed only after an authorized team member verifies the schedule.",
    "roman-urdu": "Main site visit request record kar sakta hoon; appointment authorized team ke schedule verify karne ke baad confirm hogi.",
    urdu: "میں سائٹ وزٹ کی درخواست درج کر سکتا ہوں؛ وقت کی تصدیق مجاز ٹیم شیڈول چیک کرنے کے بعد کرے گی۔",
  },
} as const;

export function detectResponseLanguage(query: string): ResponseLanguage {
  if (/\p{Script=Arabic}/u.test(query)) return "urdu";

  const tokens = query
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  const markerCount = tokens.filter((token) => ROMAN_URDU_MARKERS.has(token)).length;
  return markerCount >= 2 ? "roman-urdu" : "en";
}

function operationalIntent(query: string): keyof typeof OPERATIONAL_COPY | null {
  const normalized = query.toLowerCase();
  if (/(refund|payment issue|payment problem|wapas|واپسی|ادائیگی)/u.test(normalized)) return "payment_or_refund";
  if (/(complaint|complain|issue|problem|shikayat|شکایت)/u.test(normalized)) return "complaint";
  if (/(site visit|visit site|book visit|سائٹ وزٹ)/u.test(normalized)) return "site_visit";
  return null;
}

function factualMessage(result: RetrievalResult, language: ResponseLanguage) {
  return result.facts
    .map((fact) => {
      if (language === "roman-urdu" && fact.publicWording.romanUrdu) return fact.publicWording.romanUrdu;
      if (language === "urdu") return fact.publicWording.urdu;
      return fact.publicWording.en;
    })
    .join(" ");
}

export function buildStructuredReply(
  query: string,
  result: RetrievalResult,
  options: { offerHumanFollowUp?: boolean } = {},
): StructuredReply {
  const language = detectResponseLanguage(query);
  const offerHumanFollowUp = options.offerHumanFollowUp ?? true;

  if (result.disposition === "facts") {
    return StructuredReplySchema.parse({
      policyVersion: RESPONSE_POLICY_VERSION,
      knowledgeReleaseId: result.trace.releaseId,
      language,
      disposition: "grounded_answer",
      message: factualMessage(result, language),
      followUp: null,
      factIds: result.trace.factIds,
      conflictIds: [],
      restrictionId: null,
      requiresHumanConfirmation: false,
      leadAction: "none",
      safetyFlags: [],
    });
  }

  if (result.disposition === "restricted" && result.restrictionId) {
    const copy = RESTRICTION_COPY[result.restrictionId];
    const copyLanguage = language === "roman-urdu" ? "romanUrdu" : language;
    return StructuredReplySchema.parse({
      policyVersion: RESPONSE_POLICY_VERSION,
      knowledgeReleaseId: result.trace.releaseId,
      language,
      disposition: "human_confirmation",
      message: copy?.[copyLanguage] ?? CONFLICT_COPY[language],
      followUp: offerHumanFollowUp ? FOLLOW_UP_COPY[language] : null,
      factIds: [],
      conflictIds: [],
      restrictionId: result.restrictionId,
      requiresHumanConfirmation: true,
      leadAction: copy?.action ?? "offer_sales_follow_up",
      safetyFlags: [copy?.flag ?? "knowledge_gap"],
    });
  }

  if (result.disposition === "conflict") {
    const knownConflictIds = new Set(knowledgeRelease.conflicts.map((conflict) => conflict.id));
    const conflictIds = result.conflictIds.filter((id) => knownConflictIds.has(id));
    return StructuredReplySchema.parse({
      policyVersion: RESPONSE_POLICY_VERSION,
      knowledgeReleaseId: result.trace.releaseId,
      language,
      disposition: "human_confirmation",
      message: CONFLICT_COPY[language],
      followUp: offerHumanFollowUp ? FOLLOW_UP_COPY[language] : null,
      factIds: [],
      conflictIds,
      restrictionId: null,
      requiresHumanConfirmation: true,
      leadAction: "offer_sales_follow_up",
      safetyFlags: ["conflicted_information"],
    });
  }

  const operation = operationalIntent(query);
  if (operation) {
    const copy = OPERATIONAL_COPY[operation];
    return StructuredReplySchema.parse({
      policyVersion: RESPONSE_POLICY_VERSION,
      knowledgeReleaseId: result.trace.releaseId,
      language,
      disposition: "human_confirmation",
      message: copy[language],
      followUp: offerHumanFollowUp ? FOLLOW_UP_COPY[language] : null,
      factIds: [],
      conflictIds: [],
      restrictionId: null,
      requiresHumanConfirmation: true,
      leadAction: copy.action,
      safetyFlags: [],
    });
  }

  return StructuredReplySchema.parse({
    policyVersion: RESPONSE_POLICY_VERSION,
    knowledgeReleaseId: result.trace.releaseId,
    language,
    disposition: "clarification",
    message: CLARIFICATION_COPY[language],
    followUp: null,
    factIds: [],
    conflictIds: [],
    restrictionId: null,
    requiresHumanConfirmation: false,
    leadAction: "none",
    safetyFlags: ["knowledge_gap"],
  });
}

export const RESPONSE_POLICY = {
  version: RESPONSE_POLICY_VERSION,
  answerFirst: true,
  maximumFollowUpQuestions: 1,
  customerTone: ["warm", "concise", "human"],
  supportedLanguages: ["en", "urdu", "roman-urdu"],
  bannedFiller: ["As an AI"],
  priceRule: "Only approved starting prices may be stated; final price and discount require sales confirmation.",
  appointmentRule: "Offer a site visit request, but never confirm an appointment without staff confirmation.",
  legalRule: "Never infer an approval, NOC, entitlement, return, or commitment from an absent document.",
} as const;
