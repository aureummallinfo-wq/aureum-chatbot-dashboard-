import { randomUUID } from "node:crypto";
import { z } from "zod";
import { compileFlowGraph } from "@/lib/flows/compiler";
import { CreateFlowVersionInputSchema, SaveFlowInputSchema, type FlowReferenceCatalog, type FlowStore } from "@/lib/flows/contracts";
import { roleHasPermission, type StudioPermission, type StudioPrincipal } from "@/lib/studio/contracts";
import { StudioConflictError, StudioValidationError } from "@/lib/studio/service";

function requirePermission(actor: StudioPrincipal, permission: StudioPermission) {
  if (!roleHasPermission(actor.role, permission)) throw new StudioValidationError("permission_denied");
}

export function createFlowService(options: { store: FlowStore; references?: FlowReferenceCatalog; now?: () => Date; id?: () => string }) {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? randomUUID;
  const baseReferences = options.references ?? {
    approvedKnowledgeReleases: new Set(["aureum-kb-v1"]), approvedTools: new Set<string>(), approvedFlows: new Set<string>(),
  };
  return {
    listFlows(actor: StudioPrincipal, limit = 50) {
      requirePermission(actor, "flows.read");
      return options.store.listFlows(Math.min(Math.max(limit, 1), 100));
    },
    async saveFlow(actor: StudioPrincipal, raw: unknown, requestId = id()) {
      requirePermission(actor, "flows.write");
      const flow = SaveFlowInputSchema.parse(raw);
      const result = await options.store.saveFlow({ actor, requestId, flow, id: id(), now: now() });
      if (!result) throw new StudioConflictError("flow_revision_conflict");
      return result;
    },
    listVersions(actor: StudioPrincipal, flowId: string, limit = 50) {
      requirePermission(actor, "flows.read");
      return options.store.listVersions(z.uuid().parse(flowId), Math.min(Math.max(limit, 1), 100));
    },
    async createVersion(actor: StudioPrincipal, flowId: string, raw: unknown, requestId = id()) {
      requirePermission(actor, "flows.write");
      const version = CreateFlowVersionInputSchema.parse(raw);
      const references = {
        ...baseReferences,
        approvedFlows: new Set([...baseReferences.approvedFlows, ...await options.store.listPublishedVersionNames()]),
      };
      const { compiled, report, graphChecksum } = compileFlowGraph(version.graph, references);
      const result = await options.store.createVersion({ actor, requestId, flowId: z.uuid().parse(flowId), version, compiled, validation: report, graphChecksum, id: id(), now: now() });
      if (!result) throw new StudioConflictError("flow_version_create_conflict");
      return result;
    },
    async approveVersion(actor: StudioPrincipal, versionId: string, requestId = id()) {
      requirePermission(actor, "flows.approve");
      const result = await options.store.approveVersion({ actor, requestId, versionId: z.uuid().parse(versionId), approvalId: id(), now: now() });
      if (!result) throw new StudioConflictError("flow_version_approval_conflict");
      return result;
    },
    async publishVersion(actor: StudioPrincipal, versionId: string, requestId = id()) {
      requirePermission(actor, "flows.publish");
      const result = await options.store.publishVersion({ actor, requestId, versionId: z.uuid().parse(versionId), now: now() });
      if (!result) throw new StudioConflictError("flow_version_publish_conflict");
      return result;
    },
  };
}
