import { ANSWER_SERVICE_VERSION } from "@/lib/ai/answer-service";
import { CRM_OUTBOX_VERSION } from "@/lib/crm/contracts";
import { MULTILINGUAL_EVALUATION_VERSION } from "@/lib/evaluation/contracts";
import { OPERATIONS_VERSION } from "@/lib/operations/contracts";
import { PLATFORM_CONTRACT_VERSION } from "@/lib/platform/contract";
import { PLATFORM_TOPOLOGY_VERSION } from "@/lib/platform/topology";
import { RESPONSE_POLICY_VERSION } from "@/lib/policy/response";
import { SESSION_CONTRACT_VERSION } from "@/lib/sessions/contracts";
import { AI_STUDIO_VERSION } from "@/lib/studio/contracts";
import { RELIABILITY_VERSION } from "@/lib/reliability/contracts";
import { AGENT_REGISTRY_VERSION } from "@/lib/agents/contracts";
import { FLOW_BUILDER_VERSION } from "@/lib/flows/contracts";

export const RELEASE_CANDIDATE_VERSION = "aureum-release-candidate-2026-11-30.goal14.v1" as const;

export const RELEASE_CANDIDATE = {
  version: RELEASE_CANDIDATE_VERSION,
  contracts: {
    platform: PLATFORM_CONTRACT_VERSION,
    topology: PLATFORM_TOPOLOGY_VERSION,
    responsePolicy: RESPONSE_POLICY_VERSION,
    answerService: ANSWER_SERVICE_VERSION,
    session: SESSION_CONTRACT_VERSION,
    crmOutbox: CRM_OUTBOX_VERSION,
    evaluation: MULTILINGUAL_EVALUATION_VERSION,
    operations: OPERATIONS_VERSION,
    aiStudio: AI_STUDIO_VERSION,
    reliability: RELIABILITY_VERSION,
    agentRegistry: AGENT_REGISTRY_VERSION,
    flowBuilder: FLOW_BUILDER_VERSION,
  },
  migrations: [
    "0001-conversations-and-transcripts.sql",
    "0002-crm-outbox.sql",
    "0003-operations-and-incidents.sql",
    "0004-central-platform-identity.sql",
    "0005-ai-studio-governance.sql",
    "0006-agent-registry-and-versions.sql",
    "0007-conversation-flow-builder.sql",
  ],
  requiredGates: [
    "environment",
    "database",
    "security_headers",
    "origin_and_payload_controls",
    "multilingual_evaluation",
    "accessibility",
    "staging_smoke",
    "rollback_target",
    "operations_monitoring",
    "incident_process",
    "daily_operational_review",
    "central_server_topology",
    "dedicated_database_identity",
    "database_runtime_role",
    "backup_restore_evidence",
    "studio_identity_provider",
    "studio_rbac",
    "maker_checker_release",
    "integration_secret_boundary",
    "immutable_studio_audit",
    "deterministic_performance_gate",
    "operation_latency_budgets",
    "bounded_concurrency",
    "provider_circuit_breaker",
    "dependency_deadlines",
    "recovery_drill",
    "immutable_agent_version_snapshot",
    "agent_maker_checker_approval",
    "environment_channel_deployment_tag",
    "agent_version_runtime_pin",
    "agent_deployment_rollback_history",
    "flow_graph_validation",
    "immutable_compiled_flow_snapshot",
    "flow_maker_checker_approval",
    "consent_path_dominance",
    "bounded_flow_cycles",
    "approved_flow_references",
  ],
} as const;
