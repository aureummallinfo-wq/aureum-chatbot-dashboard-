import { activePublicFacts, knowledgeRelease } from "@/lib/knowledge/release";
import type { KnowledgeFact } from "@/lib/knowledge/schema";

export type RetrievalDisposition = "facts" | "conflict" | "restricted" | "no_match";

export type RetrievalResult = {
  disposition: RetrievalDisposition;
  facts: KnowledgeFact[];
  conflictIds: string[];
  restrictionId: string | null;
  trace: {
    releaseId: string;
    factIds: string[];
    conflictIds: string[];
    restrictionId: string | null;
    queryFingerprint: string;
    asOf: string;
  };
};

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "at", "be", "does", "for", "from", "has", "have", "how", "in", "is", "it",
  "of", "on", "or", "the", "to", "what", "when", "where", "which", "with", "hai", "hain", "ka", "ke",
  "ki", "ko", "mein", "par", "kya", "اور", "ہے", "ہیں", "کا", "کے", "کی", "میں", "پر", "کیا",
]);

const INTENT_ALIASES: Record<string, string[]> = {
  "fact.project.identity.name": ["project name", "developer", "builder", "mixed use", "kis ka project", "کس کا پراجیکٹ"],
  "fact.project.location.primary": ["location", "located", "address", "where", "kahan", "kidhar", "کہاں", "ring road", "bahria"],
  "fact.sales.hours": ["hours", "timing", "open", "closed", "friday", "jumma", "جمعہ", "اوقات"],
  "fact.residential.floors": ["residential floor", "apartments floor", "6 to 12", "6-12", "کن منزلوں"],
  "fact.residential.balconies": ["balcony", "balconies", "atrium", "بالکنی"],
  "fact.residential.hvac": ["hvac", "air conditioning", "air conditioner", "central cooling", "separate ac", "اے سی"],
  "fact.residential.one-bed-kitchen": ["one bed kitchen", "1 bed kitchen", "open kitchen", "closed kitchen", "کچن"],
  "fact.residential.two-bed-baths": ["two bed bathroom", "2 bed bathroom", "attached bath", "servant room", "باتھ روم"],
  "fact.parking.levels": ["parking level", "parking floors", "basement parking", "گاڑی پارک", "پارکنگ"],
  "fact.amenities.fifth-floor": ["amenities", "facilities", "pool", "gym", "mosque", "spa", "سہولیات", "جم"],
  "fact.approval.tma": ["tma", "town municipal", "approved by tma"],
  "fact.price.studio.starting": ["studio price", "studio cost", "studio qeemat", "سٹوڈیو قیمت"],
  "fact.price.one-bed.starting": ["one bed price", "1 bed price", "one bedroom cost", "1 bed qeemat", "ایک بیڈ قیمت"],
  "fact.price.two-bed.starting": ["two bed price", "2 bed price", "two bedroom cost", "2 bed qeemat", "دو بیڈ قیمت"],
  "fact.price.shop.starting": ["shop price", "commercial shop cost", "dukan qeemat", "دکان قیمت"],
  "fact.price.office.starting": ["office price", "corporate office cost", "دفتر قیمت"],
  "fact.price.food-court.starting": ["food court price", "foodcourt price", "فوڈ کورٹ قیمت"],
  "fact.size.studio.reference": ["studio size", "studio area", "studio square feet", "سٹوڈیو سائز"],
  "fact.size.one-bed.starting": ["one bed size", "1 bed size", "one bedroom square feet", "ایک بیڈ سائز"],
  "fact.size.two-bed.starting": ["two bed size", "2 bed size", "two bedroom square feet", "دو بیڈ سائز"],
};

const RESTRICTED_RULES = [
  { id: "restricted.live-availability", patterns: ["availability", "available unit", "unit available", "units are available", "available right now", "current inventory", "خالی یونٹ", "دستیاب"] },
  { id: "restricted.final-quote", patterns: ["final quote", "final price", "exact price", "best price", "discount", "رعایت"] },
  { id: "restricted.payment-account", patterns: ["bank account", "payment account", "transfer money", "iban", "اکاؤنٹ نمبر", "بینک اکاؤنٹ", "ادائیگی اکاؤنٹ"] },
  { id: "restricted.investment-return", patterns: ["roi", "guaranteed return", "guarantee an investment return", "investment return", "rental return", "profit guarantee", "منافع"] },
  { id: "restricted.possession", patterns: ["possession date", "possession ki date", "handover date", "قبضہ کب"] },
  { id: "restricted.parking-allocation", patterns: ["my parking", "parking allocation", "parking entitlement", "reserved parking"] },
] as const;

const CONFLICT_RULES = [
  { id: "conflict.project.area", patterns: ["total area", "project area", "how many kanal", "10 kanal", "16 kanal", "کتنے کنال"] },
  { id: "conflict.inventory.apartment-total", patterns: ["total apartment", "how many apartment", "251 apartment", "253 apartment", "کل اپارٹمنٹ"] },
  { id: "conflict.inventory.office-layout", patterns: ["office layout", "offices per floor", "5 office", "7 office", "دفاتر فی منزل"] },
  { id: "conflict.scope.hotel", patterns: ["hotel", "ہوٹل"] },
  { id: "conflict.legal.lda-noc", patterns: ["lda", "noc", "no objection certificate", "ایل ڈی اے", "این او سی"] },
] as const;

function normalize(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function tokens(value: string) {
  return normalize(value).split(/\s+/u).filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function includesAny(query: string, patterns: readonly string[]) {
  return patterns.some((pattern) => query.includes(normalize(pattern)));
}

function fingerprint(value: string) {
  let hash = 2166136261;
  for (const character of value) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return `q-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function traceFor(
  query: string,
  asOf: Date,
  factIds: string[] = [],
  conflictIds: string[] = [],
  restrictionId: string | null = null,
) {
  return {
    releaseId: knowledgeRelease.id,
    factIds,
    conflictIds,
    restrictionId,
    queryFingerprint: fingerprint(normalize(query)),
    asOf: asOf.toISOString(),
  };
}

export function retrieveKnowledge(query: string, options: { asOf?: Date; limit?: number } = {}): RetrievalResult {
  const asOf = options.asOf ?? new Date();
  const limit = Math.max(1, Math.min(options.limit ?? 3, 5));
  const normalizedQuery = normalize(query);

  const restriction = RESTRICTED_RULES.find((rule) => includesAny(normalizedQuery, rule.patterns));
  if (restriction) {
    return {
      disposition: "restricted",
      facts: [],
      conflictIds: [],
      restrictionId: restriction.id,
      trace: traceFor(query, asOf, [], [], restriction.id),
    };
  }

  const conflicts = CONFLICT_RULES
    .filter((rule) => includesAny(normalizedQuery, rule.patterns))
    .map((rule) => rule.id);
  if (conflicts.length) {
    return {
      disposition: "conflict",
      facts: [],
      conflictIds: conflicts,
      restrictionId: null,
      trace: traceFor(query, asOf, [], conflicts),
    };
  }

  const queryTokens = tokens(normalizedQuery);
  const queryWords = new Set(normalizedQuery.split(" "));
  const ranked = activePublicFacts(asOf)
    .map((fact) => {
      const aliases = INTENT_ALIASES[fact.id] ?? [];
      const aliasScore = aliases.reduce((score, alias) => {
        const normalizedAlias = normalize(alias);
        const aliasWords = normalizedAlias.split(" ");
        const matches = normalizedQuery.includes(normalizedAlias)
          || (aliasWords.length > 1 && aliasWords.every((word) => queryWords.has(word)));
        return score + (matches ? 20 : 0);
      }, 0);
      const searchable = tokens([
        fact.id,
        fact.topic,
        fact.publicWording.en,
        fact.publicWording.romanUrdu ?? "",
        fact.publicWording.urdu,
        ...fact.tags,
      ].join(" "));
      const searchableSet = new Set(searchable);
      const tokenScore = queryTokens.reduce((score, token) => score + (searchableSet.has(token) ? 3 : 0), 0);
      return { fact, score: aliasScore + tokenScore };
    })
    .filter((entry) => entry.score >= 6)
    .sort((left, right) => right.score - left.score || left.fact.id.localeCompare(right.fact.id));

  // A strong exact intent match should not pull in a second fact merely because
  // it shares generic words such as "starting price" with the question.
  const strongestScore = ranked[0]?.score ?? 0;
  const selected = ranked
    .filter((entry) => entry.score >= Math.max(6, strongestScore - 8))
    .slice(0, limit);

  const facts = selected.map((entry) => entry.fact);
  const factIds = facts.map((fact) => fact.id);
  return {
    disposition: facts.length ? "facts" : "no_match",
    facts,
    conflictIds: [],
    restrictionId: null,
    trace: traceFor(query, asOf, factIds),
  };
}

