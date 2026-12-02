import { describe, expect, it, vi } from "vitest";
import type { AgentStore, AgentVersion } from "@/lib/agents/contracts";
import type { StudioPrincipal } from "@/lib/studio/contracts";
import { compareAgentVersions, createAgentService } from "@/lib/agents/service";
import { StudioValidationError } from "@/lib/studio/service";

const manager: StudioPrincipal = {
  id: "11111111-1111-4111-8111-111111111111", email: "manager@example.com",
  displayName: "AI Manager", role: "ai_manager", status: "active",
};
const approver: StudioPrincipal = {
  id: "22222222-2222-4222-8222-222222222222", email: "approver@example.com",
  displayName: "Release Approver", role: "release_approver", status: "active",
};
const snapshot = {
  responsePolicyVersion: "policy.v1", knowledgeReleaseVersion: "knowledge.v1", flowVersion: "flow.v1",
  allowedTools: [], modelPolicy: {
    provider: "openai" as const, model: "approved-model", temperature: 0.2, deterministicFallback: true as const,
  },
  evaluationSuiteVersion: "evaluation.v1",
  runtimeLimits: { maxTurnDurationMs: 8_000, maxConversationMinutes: 30, maxConcurrentTurns: 20, maxToolCallsPerTurn: 3 },
  channels: ["website" as const],
};
const draft: AgentVersion = {
  id: "33333333-3333-4333-8333-333333333333", agentId: "44444444-4444-4444-8444-444444444444",
  version: "aureum-concierge.1", checksum: "a".repeat(64), snapshot, notes: "Initial governed version",
  status: "draft", createdBy: manager.id, approvedBy: null, publishedBy: null,
  createdAt: "2026-11-30T11:00:00.000Z", submittedAt: null, approvedAt: null, publishedAt: null,
};

function store(overrides: Partial<AgentStore> = {}): AgentStore {
  return {
    listAgents: vi.fn(async () => []), saveAgent: vi.fn(async () => null), retireAgent: vi.fn(async () => null),
    listVersions: vi.fn(async () => []), versionById: vi.fn(async () => null), createVersion: vi.fn(async () => null),
    submitVersion: vi.fn(async () => null), approveVersion: vi.fn(async () => null), deployVersion: vi.fn(async () => null),
    listDeployments: vi.fn(async () => []), rollbackDeployment: vi.fn(async () => null),
    resolveDeployment: vi.fn(async () => null), ...overrides,
  };
}

describe("Agent Registry service", () => {
  it("requires an independent approval role", async () => {
    const approved = {
      ...draft, status: "approved" as const, approvedBy: approver.id, approvedAt: "2026-11-30T11:05:00.000Z",
    };
    const service = createAgentService({ store: store({ approveVersion: vi.fn(async () => approved) }) });
    await expect(service.approveVersion(manager, draft.id)).rejects.toBeInstanceOf(StudioValidationError);
    await expect(service.approveVersion(approver, draft.id)).resolves.toMatchObject({ status: "approved" });
  });

  it("reports exact snapshot differences", () => {
    const right = {
      ...draft, id: "55555555-5555-4555-8555-555555555555", version: "aureum-concierge.2",
      checksum: "b".repeat(64), snapshot: { ...snapshot, flowVersion: "flow.v2" },
    };
    expect(compareAgentVersions(draft, right)).toMatchObject({
      identical: false, changedPaths: ["flowVersion"],
    });
  });

  it("allows deployment only through the deploy permission", async () => {
    const deployVersion = vi.fn(async () => ({
      environment: "staging" as const, channel: "website" as const, agentId: draft.agentId,
      agentSlug: "aureum-concierge", versionId: draft.id, version: draft.version, checksum: draft.checksum,
      snapshot, generation: 1, deployedBy: manager.id, deployedAt: "2026-11-30T11:10:00.000Z",
      rollbackFromVersionId: null,
    }));
    const service = createAgentService({ store: store({ deployVersion }) });
    await expect(service.deployVersion(approver, draft.id, { environment: "staging", channel: "website" }))
      .rejects.toBeInstanceOf(StudioValidationError);
    await expect(service.deployVersion(manager, draft.id, { environment: "staging", channel: "website" }))
      .resolves.toMatchObject({ generation: 1, version: draft.version });
  });
});
