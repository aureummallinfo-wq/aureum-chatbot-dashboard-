import { activePublicFacts, knowledgeRelease } from "@/lib/knowledge/release";

export const KNOWLEDGE_INSIGHTS_VERSION = "aureum-knowledge-insights.v1" as const;

const DAY_MS = 24 * 60 * 60 * 1_000;

function titleCase(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function hasUrduScript(value: string) {
  return /\p{Script=Arabic}/u.test(value);
}

export function buildKnowledgeOverview(asOf: Date = new Date()) {
  const activeFacts = activePublicFacts(asOf);
  const topicCounts = new Map<string, number>();
  const ownerCounts = new Map<string, number>();
  const sources = new Set<string>();

  for (const fact of knowledgeRelease.facts) {
    topicCounts.set(fact.topic, (topicCounts.get(fact.topic) ?? 0) + 1);
    ownerCounts.set(fact.owner, (ownerCounts.get(fact.owner) ?? 0) + 1);
    for (const source of fact.sourceRefs) sources.add(source);
  }

  const topics = [...topicCounts.entries()]
    .map(([id, count]) => ({ id, label: titleCase(id), count }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));

  const owners = [...ownerCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name));

  const expiringFacts = knowledgeRelease.facts
    .filter((fact) => fact.expiresAt && new Date(fact.expiresAt).getTime() >= asOf.getTime())
    .map((fact) => ({
      id: fact.id,
      topic: titleCase(fact.topic),
      owner: fact.owner,
      expiresAt: fact.expiresAt as string,
      daysRemaining: Math.ceil((new Date(fact.expiresAt as string).getTime() - asOf.getTime()) / DAY_MS),
    }))
    .sort((left, right) => left.daysRemaining - right.daysRemaining || left.id.localeCompare(right.id));

  const expiredFacts = knowledgeRelease.facts.filter(
    (fact) => fact.expiresAt && new Date(fact.expiresAt).getTime() < asOf.getTime(),
  );

  const languageCoverage = {
    en: knowledgeRelease.facts.filter((fact) => fact.publicWording.en.trim().length >= 5).length,
    romanUrdu: knowledgeRelease.facts.filter((fact) => (fact.publicWording.romanUrdu?.trim().length ?? 0) >= 5).length,
    urdu: knowledgeRelease.facts.filter((fact) => hasUrduScript(fact.publicWording.urdu)).length,
  };

  const completeLanguageFacts = knowledgeRelease.facts.filter(
    (fact) => fact.publicWording.en.trim().length >= 5
      && (fact.publicWording.romanUrdu?.trim().length ?? 0) >= 5
      && hasUrduScript(fact.publicWording.urdu),
  ).length;

  return {
    contractVersion: KNOWLEDGE_INSIGHTS_VERSION,
    release: {
      id: knowledgeRelease.id,
      version: knowledgeRelease.version,
      status: knowledgeRelease.status,
      createdAt: knowledgeRelease.createdAt,
    },
    totals: {
      facts: knowledgeRelease.facts.length,
      activeFacts: activeFacts.length,
      expiredFacts: expiredFacts.length,
      conflicts: knowledgeRelease.conflicts.length,
      topics: topics.length,
      owners: owners.length,
      sources: sources.size,
      completeLanguageFacts,
      expiringWithin45Days: expiringFacts.filter((fact) => fact.daysRemaining <= 45).length,
    },
    languageCoverage,
    topics,
    owners,
    expiringFacts,
    sourceHierarchy: knowledgeRelease.sourceHierarchy,
    conflicts: knowledgeRelease.conflicts,
  };
}
