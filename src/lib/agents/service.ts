import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AgentEnvironmentSchema,
  AgentVersionSnapshotSchema,
  CreateAgentVersionInputSchema,
  DeployAgentVersionInputSchema,
  RollbackAgentDeploymentInputSchema,
  SaveAgentInputSchema,
  type AgentStore,
  type AgentVersion,
} from "@/lib/agents/contracts";
import { ChannelSchema } from "@/lib/platform/contract";
import { roleHasPermission, type StudioPermission, type StudioPrincipal } from "@/lib/studio/contracts";
import { canonicalJson, contentChecksum, StudioConflictError, StudioValidationError } from "@/lib/studio/service";

function requirePermission(actor: StudioPrincipal, permission: StudioPermission) {
  if (!roleHasPermission(actor.role, permission)) throw new StudioValidationError("permission_denied");
}

function changedPaths(left: unknown, right: unknown, prefix = ""): string[] {
  if (canonicalJson(left) === canonicalJson(right)) return [];
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return [prefix || "$snapshot"];
  if (Array.isArray(left) || Array.isArray(right)) return [prefix || "$snapshot"];
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  return [...new Set([...Object.keys(leftRecord), ...Object.keys(rightRecord)])]
    .sort()
    .flatMap((key) => changedPaths(leftRecord[key], rightRecord[key], prefix ? `${prefix}.${key}` : key));
}

export function compareAgentVersions(left: AgentVersion, right: AgentVersion) {
  if (left.agentId !== right.agentId) throw new StudioValidationError("agent_version_compare_mismatch");
  return {
    agentId: left.agentId,
    left: { id: left.id, version: left.version, checksum: left.checksum, status: left.status },
    right: { id: right.id, version: right.version, checksum: right.checksum, status: right.status },
    identical: left.checksum === right.checksum,
    changedPaths: changedPaths(left.snapshot, right.snapshot),
  };
}

export function createAgentService(options: { store: AgentStore; now?: () => Date; id?: () => string }) {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? randomUUID;
  return {
    listAgents(actor: StudioPrincipal, limit = 50) {
      requirePermission(actor, "agents.read");
      return options.store.listAgents(Math.min(Math.max(limit, 1), 100));
    },
    async saveAgent(actor: StudioPrincipal, raw: unknown, requestId = id()) {
      requirePermission(actor, "agents.write");
      const agent = SaveAgentInputSchema.parse(raw);
      const result = await options.store.saveAgent({ actor, requestId, agent, id: id(), now: now() });
      if (!result) throw new StudioConflictError("agent_revision_conflict");
      return result;
    },
    async retireAgent(actor: StudioPrincipal, agentId: string, requestId = id()) {
      requirePermission(actor, "agents.write");
      const result = await options.store.retireAgent({ actor, requestId, agentId: z.uuid().parse(agentId), now: now() });
      if (!result) throw new StudioConflictError("agent_retire_conflict");
      return result;
    },
    listVersions(actor: StudioPrincipal, agentId: string, limit = 50) {
      requirePermission(actor, "agents.read");
      return options.store.listVersions(z.uuid().parse(agentId), Math.min(Math.max(limit, 1), 100));
    },
    async createVersion(actor: StudioPrincipal, agentId: string, raw: unknown, requestId = id()) {
      requirePermission(actor, "agents.write");
      const version = CreateAgentVersionInputSchema.parse(raw);
      const snapshot = AgentVersionSnapshotSchema.parse(version.snapshot);
      const result = await options.store.createVersion({
        actor,
        requestId,
        agentId: z.uuid().parse(agentId),
        version: { ...version, snapshot },
        checksum: contentChecksum(snapshot),
        id: id(),
        now: now(),
      });
      if (!result) throw new StudioConflictError("agent_version_create_conflict");
      return result;
    },
    async submitVersion(actor: StudioPrincipal, versionId: string, requestId = id()) {
      requirePermission(actor, "agents.write");
      const result = await options.store.submitVersion({ actor, requestId, versionId: z.uuid().parse(versionId), now: now() });
      if (!result) throw new StudioConflictError("agent_version_submit_conflict");
      return result;
    },
    async approveVersion(actor: StudioPrincipal, versionId: string, requestId = id()) {
      requirePermission(actor, "agents.approve");
      const result = await options.store.approveVersion({
        actor, requestId, versionId: z.uuid().parse(versionId), approvalId: id(), now: now(),
      });
      if (!result) throw new StudioConflictError("agent_version_approval_conflict");
      return result;
    },
    async deployVersion(actor: StudioPrincipal, versionId: string, raw: unknown, requestId = id()) {
      requirePermission(actor, "agents.deploy");
      const deployment = DeployAgentVersionInputSchema.parse(raw);
      const result = await options.store.deployVersion({
        actor, requestId, versionId: z.uuid().parse(versionId), deployment, historyId: id(), now: now(),
      });
      if (!result) throw new StudioConflictError("agent_version_deploy_conflict");
      return result;
    },
    listDeployments(actor: StudioPrincipal) {
      requirePermission(actor, "agents.read");
      return options.store.listDeployments();
    },
    async rollbackDeployment(actor: StudioPrincipal, raw: unknown, requestId = id()) {
      requirePermission(actor, "agents.deploy");
      const rollback = RollbackAgentDeploymentInputSchema.parse(raw);
      const result = await options.store.rollbackDeployment({ actor, requestId, rollback, historyId: id(), now: now() });
      if (!result) throw new StudioConflictError("agent_deployment_rollback_conflict");
      return result;
    },
    async compareVersions(actor: StudioPrincipal, leftId: string, rightId: string) {
      requirePermission(actor, "agents.read");
      const [left, right] = await Promise.all([
        options.store.versionById(z.uuid().parse(leftId)),
        options.store.versionById(z.uuid().parse(rightId)),
      ]);
      if (!left || !right) throw new StudioConflictError("agent_version_not_found");
      return compareAgentVersions(left, right);
    },
    resolveDeployment(environment: unknown, channel: unknown) {
      return options.store.resolveDeployment(AgentEnvironmentSchema.parse(environment), ChannelSchema.parse(channel));
    },
  };
}
