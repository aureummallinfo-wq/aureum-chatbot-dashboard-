import { readFileSync } from "node:fs";
import { AgentVersionSnapshotSchema } from "../src/lib/agents/contracts.ts";
import { compareAgentVersions, createAgentService } from "../src/lib/agents/service.ts";
import { roleHasPermission } from "../src/lib/studio/contracts.ts";
import { contentChecksum } from "../src/lib/studio/service.ts";

const manager = {
  id: "11111111-1111-4111-8111-111111111111", email: "manager@example.com",
  displayName: "AI Manager", role: "ai_manager", status: "active",
};
const approver = {
  id: "22222222-2222-4222-8222-222222222222", email: "approver@example.com",
  displayName: "Release Approver", role: "release_approver", status: "active",
};
const agentId = "33333333-3333-4333-8333-333333333333";
const versionOneId = "44444444-4444-4444-8444-444444444444";
const versionTwoId = "55555555-5555-4555-8555-555555555555";

const snapshot = AgentVersionSnapshotSchema.parse({
  responsePolicyVersion: "aureum-response-policy.v1",
  knowledgeReleaseVersion: "aureum-kb-v1",
  flowVersion: "aureum-flow-placeholder.v1",
  allowedTools: [],
  modelPolicy: { provider: "openai", model: "approved-model", temperature: 0.2, deterministicFallback: true },
  evaluationSuiteVersion: "aureum-multilingual-eval.v1",
  runtimeLimits: { maxTurnDurationMs: 8_000, maxConversationMinutes: 30, maxConcurrentTurns: 20, maxToolCallsPerTurn: 3 },
  channels: ["website"],
});

const versions = new Map();
let nextVersionId = versionOneId;
let deployment = null;
const store = {
  listAgents: async () => [], saveAgent: async () => null, retireAgent: async () => null,
  listVersions: async () => [...versions.values()],
  versionById: async (id) => versions.get(id) ?? null,
  createVersion: async (input) => {
    const version = {
      id: nextVersionId, agentId: input.agentId, version: input.version.version, checksum: input.checksum,
      snapshot: input.version.snapshot, notes: input.version.notes, status: "draft", createdBy: input.actor.id,
      approvedBy: null, publishedBy: null, createdAt: input.now.toISOString(), submittedAt: null,
      approvedAt: null, publishedAt: null,
    };
    versions.set(version.id, version);
    return version;
  },
  submitVersion: async (input) => {
    const current = versions.get(input.versionId);
    if (!current || current.status !== "draft") return null;
    const next = { ...current, status: "pending_approval", submittedAt: input.now.toISOString() };
    versions.set(next.id, next);
    return next;
  },
  approveVersion: async (input) => {
    const current = versions.get(input.versionId);
    if (!current || current.status !== "pending_approval" || current.createdBy === input.actor.id) return null;
    const next = { ...current, status: "approved", approvedBy: input.actor.id, approvedAt: input.now.toISOString() };
    versions.set(next.id, next);
    return next;
  },
  deployVersion: async (input) => {
    const current = versions.get(input.versionId);
    if (!current || !["approved", "published"].includes(current.status)) return null;
    const published = { ...current, status: "published", publishedBy: input.actor.id, publishedAt: input.now.toISOString() };
    versions.set(published.id, published);
    deployment = {
      environment: input.deployment.environment, channel: input.deployment.channel, agentId,
      agentSlug: "aureum-website-concierge", versionId: published.id, version: published.version,
      checksum: published.checksum, snapshot: published.snapshot, generation: (deployment?.generation ?? 0) + 1,
      deployedBy: input.actor.id, deployedAt: input.now.toISOString(), rollbackFromVersionId: deployment?.versionId ?? null,
    };
    return deployment;
  },
  listDeployments: async () => deployment ? [deployment] : [],
  rollbackDeployment: async (input) => {
    const target = versions.get(input.rollback.targetVersionId);
    if (!deployment || !target || target.status !== "published") return null;
    deployment = {
      ...deployment, versionId: target.id, version: target.version, checksum: target.checksum, snapshot: target.snapshot,
      generation: deployment.generation + 1, deployedBy: input.actor.id, deployedAt: input.now.toISOString(),
      rollbackFromVersionId: deployment.versionId,
    };
    return deployment;
  },
  resolveDeployment: async () => deployment,
};

let sequence = 0;
const ids = [
  "66666666-6666-4666-8666-666666666666", "77777777-7777-4777-8777-777777777777",
  "88888888-8888-4888-8888-888888888888", "99999999-9999-4999-8999-999999999999",
];
const service = createAgentService({ store, id: () => ids[sequence++ % ids.length], now: () => new Date("2026-11-30T12:00:00.000Z") });

await service.createVersion(manager, agentId, { version: "aureum-concierge.1", notes: "First candidate", snapshot });
await service.submitVersion(manager, versionOneId);
let creatorApprovalDenied = false;
try { await service.approveVersion(manager, versionOneId); } catch { creatorApprovalDenied = true; }
await service.approveVersion(approver, versionOneId);
await service.deployVersion(manager, versionOneId, { environment: "staging", channel: "website" });

nextVersionId = versionTwoId;
const snapshotTwo = { ...snapshot, flowVersion: "aureum-flow-placeholder.v2" };
await service.createVersion(manager, agentId, { version: "aureum-concierge.2", notes: "Second candidate", snapshot: snapshotTwo });
const comparison = compareAgentVersions(versions.get(versionOneId), versions.get(versionTwoId));

const migration = readFileSync("docs/sql/0006-agent-registry-and-versions.sql", "utf8");
const sessionStore = readFileSync("src/lib/sessions/neon-store.ts", "utf8");
const checks = {
  snapshotChecksumStable: contentChecksum(snapshot) === contentChecksum({ ...snapshot }),
  creatorApprovalDenied,
  approverCannotDeploy: !roleHasPermission("release_approver", "agents.deploy"),
  managerCannotApprove: !roleHasPermission("ai_manager", "agents.approve"),
  comparisonExact: comparison.changedPaths.length === 1 && comparison.changedPaths[0] === "flowVersion",
  snapshotTrigger: migration.includes("chatbot_agent_version_snapshot_immutable"),
  approvalTrigger: migration.includes("chatbot_agent_version_approval_immutable"),
  deploymentHistoryTrigger: migration.includes("chatbot_agent_deployment_history_immutable"),
  makerCheckerSql: migration.includes("approved_by IS NULL OR approved_by <> created_by"),
  historyBackedRollback: migration.includes("chatbot_agent_deployment_history"),
  conversationRuntimePin: sessionStore.includes("agent_snapshot_checksum") && sessionStore.includes("input.agent.versionId"),
  noDestructiveMigration: !/\b(?:DROP|TRUNCATE)\b/i.test(migration),
};
const gatePassed = Object.values(checks).every(Boolean);
console.log(JSON.stringify({
  suite: "aureum-agent-registry-local-gate-2026-11-30.v1",
  registryVersion: "aureum-agent-registry-2026-11-30.v1",
  checks,
  comparison: { identical: comparison.identical, changedPaths: comparison.changedPaths },
  deployed: deployment && { environment: deployment.environment, channel: deployment.channel, version: deployment.version, generation: deployment.generation },
  gatePassed,
}, null, 2));
process.exitCode = gatePassed ? 0 : 1;
