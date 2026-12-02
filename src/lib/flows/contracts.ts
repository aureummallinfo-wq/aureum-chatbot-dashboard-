import { z } from "zod";
import type { StudioPrincipal } from "@/lib/studio/contracts";

export const FLOW_BUILDER_VERSION = "aureum-flow-builder-2026-11-30.v1" as const;
export const FLOW_GRAPH_SCHEMA_VERSION = "aureum-flow-graph.v1" as const;

const NodeIdSchema = z.string().trim().regex(/^[a-z][a-z0-9_-]{1,62}$/);
const VersionRefSchema = z.string().trim().regex(/^[a-z0-9][a-z0-9._-]{2,159}$/);
const PositionSchema = z.object({ x: z.number().finite(), y: z.number().finite() }).optional();
const baseNode = { id: NodeIdSchema, name: z.string().trim().min(2).max(120), position: PositionSchema };

export const FlowNodeSchema = z.discriminatedUnion("type", [
  z.object({ ...baseNode, type: z.literal("start") }),
  z.object({
    ...baseNode, type: z.literal("registration_consent"),
    requiredFields: z.array(z.enum(["first_name", "last_name", "phone", "email", "interest"])).min(2).max(5),
    minimumIdentity: z.literal("name_and_phone"), consentVersion: VersionRefSchema,
  }),
  z.object({
    ...baseNode, type: z.literal("ai_conversation"), policyGuard: z.literal(true),
    knowledgeReleaseVersion: VersionRefSchema, instructions: z.string().trim().max(2_000).default(""),
  }),
  z.object({
    ...baseNode, type: z.literal("deterministic_message"), policyGuard: z.literal(true),
    messages: z.object({
      en: z.string().trim().min(1).max(700), romanUrdu: z.string().trim().min(1).max(700),
      urdu: z.string().trim().min(1).max(700),
    }),
  }),
  z.object({ ...baseNode, type: z.literal("condition") }),
  z.object({
    ...baseNode, type: z.literal("knowledge_scope"), knowledgeReleaseVersion: VersionRefSchema,
    factIds: z.array(z.string().trim().min(3).max(160)).max(100).default([]),
  }),
  z.object({
    ...baseNode, type: z.literal("tool_call"), toolKey: z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/),
    toolVersion: VersionRefSchema, operation: z.enum(["read", "write"]),
    idempotencyRequired: z.boolean(),
  }),
  z.object({
    ...baseNode, type: z.literal("variable_extract"), variables: z.array(z.object({
      name: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
      source: z.enum(["message", "registration", "tool_output"]), required: z.boolean(),
    })).min(1).max(30),
  }),
  z.object({
    ...baseNode, type: z.literal("channel_handoff_request"),
    requestType: z.enum(["sales_follow_up", "site_visit", "callback"]),
    createsLiveAgentSession: z.literal(false),
  }),
  z.object({
    ...baseNode, type: z.literal("subflow"), flowVersion: VersionRefSchema,
    maxDepth: z.number().int().min(1).max(5),
  }),
  z.object({ ...baseNode, type: z.literal("end"), outcome: z.enum(["completed", "closed", "follow_up_requested", "site_visit_requested"]) }),
]);
export type FlowNode = z.infer<typeof FlowNodeSchema>;

export const FlowPredicateSchema = z.object({
  variable: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
  operator: z.enum(["equals", "not_equals", "contains", "exists", "greater_than", "less_than"]),
  value: z.union([z.string(), z.number(), z.boolean()]).nullable().default(null),
});

export const FlowEdgeSchema = z.object({
  id: NodeIdSchema,
  from: NodeIdSchema,
  to: NodeIdSchema,
  kind: z.enum(["always", "match", "fallback", "success", "error"]),
  label: z.string().trim().max(120).default(""),
  priority: z.number().int().min(0).max(100).default(0),
  predicate: FlowPredicateSchema.optional(),
  loopLimit: z.number().int().min(1).max(10).optional(),
}).superRefine((edge, context) => {
  if (edge.kind === "match" && !edge.predicate) {
    context.addIssue({ code: "custom", message: "Match edges require a predicate.", path: ["predicate"] });
  }
  if (edge.kind !== "match" && edge.predicate) {
    context.addIssue({ code: "custom", message: "Only match edges may contain a predicate.", path: ["predicate"] });
  }
});
export type FlowEdge = z.infer<typeof FlowEdgeSchema>;

export const FlowGraphSchema = z.object({
  schemaVersion: z.literal(FLOW_GRAPH_SCHEMA_VERSION),
  nodes: z.array(FlowNodeSchema).min(2).max(250),
  edges: z.array(FlowEdgeSchema).min(1).max(1_000),
});
export type FlowGraph = z.infer<typeof FlowGraphSchema>;

export const FlowValidationIssueSchema = z.object({
  code: z.string().regex(/^[a-z0-9_]{3,80}$/), severity: z.enum(["error", "warning"]),
  message: z.string().min(3).max(300), nodeId: NodeIdSchema.nullable(), edgeId: NodeIdSchema.nullable(),
});
export const FlowValidationReportSchema = z.object({
  valid: z.boolean(), issues: z.array(FlowValidationIssueSchema),
  nodeCount: z.number().int().nonnegative(), edgeCount: z.number().int().nonnegative(),
  reachableNodeCount: z.number().int().nonnegative(), startNodeId: NodeIdSchema.nullable(),
  reachableEndNodeIds: z.array(NodeIdSchema),
});
export type FlowValidationReport = z.infer<typeof FlowValidationReportSchema>;

export const CompiledFlowSchema = z.object({
  builderVersion: z.literal(FLOW_BUILDER_VERSION), graphSchemaVersion: z.literal(FLOW_GRAPH_SCHEMA_VERSION),
  entryNodeId: NodeIdSchema, nodes: z.array(FlowNodeSchema), edges: z.array(FlowEdgeSchema),
  adjacency: z.record(NodeIdSchema, z.array(NodeIdSchema)), checksum: z.string().regex(/^[a-f0-9]{64}$/),
});
export type CompiledFlow = z.infer<typeof CompiledFlowSchema>;

export type FlowReferenceCatalog = {
  approvedKnowledgeReleases: ReadonlySet<string>;
  approvedTools: ReadonlySet<string>;
  approvedFlows: ReadonlySet<string>;
};

export const SaveFlowInputSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,79}$/),
  displayName: z.string().trim().min(3).max(120), description: z.string().trim().min(10).max(1_000),
  expectedRevision: z.number().int().nonnegative(),
});
export const FlowSchema = z.object({
  id: z.uuid(), slug: z.string(), displayName: z.string(), description: z.string(), ownerId: z.uuid(),
  lifecycle: z.enum(["draft", "active", "retired"]), revision: z.number().int().positive(),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), updatedBy: z.uuid(),
});
export type Flow = z.infer<typeof FlowSchema>;

export const CreateFlowVersionInputSchema = z.object({
  version: VersionRefSchema, notes: z.string().trim().max(2_000).default(""), graph: FlowGraphSchema,
});
export const FlowVersionSchema = z.object({
  id: z.uuid(), flowId: z.uuid(), version: VersionRefSchema, graphChecksum: z.string().regex(/^[a-f0-9]{64}$/),
  compiledChecksum: z.string().regex(/^[a-f0-9]{64}$/), graph: FlowGraphSchema, compiled: CompiledFlowSchema,
  validation: FlowValidationReportSchema, notes: z.string(),
  status: z.enum(["validated", "approved", "published", "retired"]),
  createdBy: z.uuid(), approvedBy: z.uuid().nullable(), publishedBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(), approvedAt: z.iso.datetime().nullable(), publishedAt: z.iso.datetime().nullable(),
});
export type FlowVersion = z.infer<typeof FlowVersionSchema>;

export type FlowStore = {
  listFlows(limit: number): Promise<Flow[]>;
  saveFlow(input: { actor: StudioPrincipal; requestId: string; flow: z.infer<typeof SaveFlowInputSchema>; id: string; now: Date }): Promise<Flow | null>;
  listVersions(flowId: string, limit: number): Promise<FlowVersion[]>;
  createVersion(input: { actor: StudioPrincipal; requestId: string; flowId: string; version: z.infer<typeof CreateFlowVersionInputSchema>; compiled: CompiledFlow; validation: FlowValidationReport; graphChecksum: string; id: string; now: Date }): Promise<FlowVersion | null>;
  approveVersion(input: { actor: StudioPrincipal; requestId: string; versionId: string; approvalId: string; now: Date }): Promise<FlowVersion | null>;
  publishVersion(input: { actor: StudioPrincipal; requestId: string; versionId: string; now: Date }): Promise<FlowVersion | null>;
  versionByVersion(version: string): Promise<FlowVersion | null>;
  listPublishedVersionNames(): Promise<string[]>;
};
