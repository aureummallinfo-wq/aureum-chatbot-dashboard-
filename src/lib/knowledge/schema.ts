import { z } from "zod";

export const KNOWLEDGE_RELEASE_ID = "aureum-kb-v1" as const;

export const FactStateSchema = z.enum(["approved", "restricted", "sales_confirmation"]);
export const AuthoritySchema = z.enum([
  "authorized_project_instruction",
  "inventory_sheet",
  "approved_price_baseline",
  "approved_drawing",
  "project_marketing_document",
]);

export const KnowledgeFactSchema = z.object({
  id: z.string().regex(/^fact\.[a-z0-9_.-]+$/),
  topic: z.string().min(2),
  state: FactStateSchema,
  authority: AuthoritySchema,
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional(),
  unit: z.string().optional(),
  publicWording: z.object({
    en: z.string().min(5),
    romanUrdu: z.string().min(5).optional(),
    urdu: z.string().min(5),
  }),
  qualifiers: z.array(z.string()).default([]),
  sourceRefs: z.array(z.string().min(3)).min(1),
  effectiveAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().optional(),
  owner: z.string().min(2),
  tags: z.array(z.string()).min(1),
});

export const ConflictRecordSchema = z.object({
  id: z.string().regex(/^conflict\.[a-z0-9_.-]+$/),
  topic: z.string().min(2),
  observedValues: z.array(z.string()).min(2),
  customerWording: z.string().min(5),
  resolutionRequired: z.string().min(5),
  state: z.literal("sales_confirmation"),
  sourceRefs: z.array(z.string()).min(1),
});

export const KnowledgeReleaseSchema = z.object({
  id: z.literal(KNOWLEDGE_RELEASE_ID),
  version: z.literal(1),
  status: z.literal("candidate"),
  createdAt: z.iso.datetime(),
  sourceHierarchy: z.array(z.string()).min(3),
  facts: z.array(KnowledgeFactSchema).min(1),
  conflicts: z.array(ConflictRecordSchema),
});

export type KnowledgeFact = z.infer<typeof KnowledgeFactSchema>;
export type KnowledgeRelease = z.infer<typeof KnowledgeReleaseSchema>;

