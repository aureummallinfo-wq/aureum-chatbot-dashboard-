import rawRelease from "@/knowledge/releases/aureum-kb-v1.json";
import { KnowledgeReleaseSchema, type KnowledgeFact } from "@/lib/knowledge/schema";

export const knowledgeRelease = KnowledgeReleaseSchema.parse(rawRelease);

export function activePublicFacts(asOf: Date = new Date()): KnowledgeFact[] {
  const timestamp = asOf.getTime();

  return knowledgeRelease.facts.filter((fact) => {
    if (fact.state !== "approved") return false;
    if (new Date(fact.effectiveAt).getTime() > timestamp) return false;
    if (fact.expiresAt && new Date(fact.expiresAt).getTime() < timestamp) return false;
    return true;
  });
}

export function publicFactById(id: string, asOf: Date = new Date()) {
  return activePublicFacts(asOf).find((fact) => fact.id === id) ?? null;
}

export function conflictsForTopic(topic: string) {
  return knowledgeRelease.conflicts.filter((conflict) => conflict.topic === topic);
}

export function searchPublicFacts(query: string, asOf: Date = new Date()) {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((term) => term.length > 1);

  return activePublicFacts(asOf)
    .map((fact) => {
      const haystack = [
        fact.id,
        fact.topic,
        fact.publicWording.en,
        fact.publicWording.romanUrdu ?? "",
        fact.publicWording.urdu,
        ...fact.tags,
      ]
        .join(" ")
        .toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      return { fact, score };
    })
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score);
}

