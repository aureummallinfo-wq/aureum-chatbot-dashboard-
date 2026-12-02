import { z } from "zod";
import { ChannelSchema } from "@/lib/platform/contract";
import type { StudioPrincipal } from "@/lib/studio/contracts";

export const AGENT_REGISTRY_VERSION = "aureum-agent-registry-2026-11-30.v1" as const;

export const AgentLifecycleSchema = z.enum(["draft", "active", "retired"]);
export const AgentVersionStatusSchema = z.enum([
  "draft",
  "pending_approval",
  "approved",
  "published",
  "retired",
]);
export const AgentEnvironmentSchema = z.enum(["staging", "production"]);

export const AgentRuntimeLimitsSchema = z.object({
  maxTurnDurationMs: z.number().int().min(500).max(60_000),
  maxConversationMinutes: z.number().int().min(2).max(1_440),
  maxConcurrentTurns: z.number().int().min(1).max(1_000),
  maxToolCallsPerTurn: z.number().int().min(0).max(20),
});

export const AgentModelPolicySchema = z.object({
  provider: z.enum(["openai", "deterministic"]),
  model: z.string().trim().min(2).max(120),
  temperature: z.number().min(0).max(1),
  deterministicFallback: z.literal(true),
});

export const AgentVersionSnapshotSchema = z.object({
  responsePolicyVersion: z.string().trim().min(3).max(160),
  knowledgeReleaseVersion: z.string().trim().min(3).max(160),
  flowVersion: z.string().trim().min(3).max(160),
  allowedTools: z.array(z.object({
    key: z.string().trim().regex(/^[a-z][a-z0-9_-]{2,62}$/),
    version: z.string().trim().min(1).max(80),
  })).max(50),
  modelPolicy: AgentModelPolicySchema,
  evaluationSuiteVersion: z.string().trim().min(3).max(160),
  runtimeLimits: AgentRuntimeLimitsSchema,
  channels: z.array(ChannelSchema).min(1).max(4).transform((values) => [...new Set(values)].sort()),
});
export type AgentVersionSnapshot = z.infer<typeof AgentVersionSnapshotSchema>;

export const SaveAgentInputSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,79}$/),
  displayName: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1_000),
  supportedChannels: z.array(ChannelSchema).min(1).max(4).transform((values) => [...new Set(values)].sort()),
  expectedRevision: z.number().int().nonnegative(),
});

export const AgentSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  displayName: z.string(),
  description: z.string(),
  ownerId: z.uuid(),
  lifecycle: AgentLifecycleSchema,
  supportedChannels: z.array(ChannelSchema),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  updatedBy: z.uuid(),
});
export type Agent = z.infer<typeof AgentSchema>;

export const CreateAgentVersionInputSchema = z.object({
  version: z.string().trim().regex(/^[a-z0-9][a-z0-9._-]{2,79}$/),
  notes: z.string().trim().max(2_000).default(""),
  snapshot: AgentVersionSnapshotSchema,
});

export const AgentVersionSchema = z.object({
  id: z.uuid(),
  agentId: z.uuid(),
  version: z.string(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  snapshot: AgentVersionSnapshotSchema,
  notes: z.string(),
  status: AgentVersionStatusSchema,
  createdBy: z.uuid(),
  approvedBy: z.uuid().nullable(),
  publishedBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  submittedAt: z.iso.datetime().nullable(),
  approvedAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
});
export type AgentVersion = z.infer<typeof AgentVersionSchema>;

export const DeployAgentVersionInputSchema = z.object({
  environment: AgentEnvironmentSchema,
  channel: ChannelSchema,
});

export const RollbackAgentDeploymentInputSchema = z.object({
  environment: AgentEnvironmentSchema,
  channel: ChannelSchema,
  targetVersionId: z.uuid(),
  reason: z.string().trim().min(10).max(1_000),
});

export const AgentDeploymentSchema = z.object({
  environment: AgentEnvironmentSchema,
  channel: ChannelSchema,
  agentId: z.uuid(),
  agentSlug: z.string(),
  versionId: z.uuid(),
  version: z.string(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  snapshot: AgentVersionSnapshotSchema,
  generation: z.number().int().positive(),
  deployedBy: z.uuid(),
  deployedAt: z.iso.datetime(),
  rollbackFromVersionId: z.uuid().nullable(),
});
export type AgentDeployment = z.infer<typeof AgentDeploymentSchema>;

export const AgentRuntimePinSchema = z.object({
  environment: AgentEnvironmentSchema,
  channel: ChannelSchema,
  agentId: z.uuid().nullable(),
  agentSlug: z.string().min(3).max(80),
  versionId: z.uuid().nullable(),
  version: z.string().min(3).max(80),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  generation: z.number().int().positive(),
});
export type AgentRuntimePin = z.infer<typeof AgentRuntimePinSchema>;

export type AgentStore = {
  listAgents(limit: number): Promise<Agent[]>;
  saveAgent(input: { actor: StudioPrincipal; requestId: string; agent: z.infer<typeof SaveAgentInputSchema>; id: string; now: Date }): Promise<Agent | null>;
  retireAgent(input: { actor: StudioPrincipal; requestId: string; agentId: string; now: Date }): Promise<Agent | null>;
  listVersions(agentId: string, limit: number): Promise<AgentVersion[]>;
  versionById(versionId: string): Promise<AgentVersion | null>;
  createVersion(input: { actor: StudioPrincipal; requestId: string; agentId: string; version: z.infer<typeof CreateAgentVersionInputSchema>; checksum: string; id: string; now: Date }): Promise<AgentVersion | null>;
  submitVersion(input: { actor: StudioPrincipal; requestId: string; versionId: string; now: Date }): Promise<AgentVersion | null>;
  approveVersion(input: { actor: StudioPrincipal; requestId: string; versionId: string; approvalId: string; now: Date }): Promise<AgentVersion | null>;
  deployVersion(input: { actor: StudioPrincipal; requestId: string; versionId: string; deployment: z.infer<typeof DeployAgentVersionInputSchema>; historyId: string; now: Date }): Promise<AgentDeployment | null>;
  listDeployments(): Promise<AgentDeployment[]>;
  rollbackDeployment(input: { actor: StudioPrincipal; requestId: string; rollback: z.infer<typeof RollbackAgentDeploymentInputSchema>; historyId: string; now: Date }): Promise<AgentDeployment | null>;
  resolveDeployment(environment: z.infer<typeof AgentEnvironmentSchema>, channel: z.infer<typeof ChannelSchema>): Promise<AgentDeployment | null>;
};
