import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AgentDeploymentSchema,
  AgentSchema,
  AgentVersionSchema,
  type AgentStore,
} from "@/lib/agents/contracts";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";

const IntegerSchema = z.union([z.number(), z.string().regex(/^\d+$/)]).transform(Number);

function agentFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), slug: z.string(), display_name: z.string(), description: z.string(), owner_id: z.string(),
    lifecycle: z.string(), supported_channels: z.array(z.string()), revision: IntegerSchema,
    created_at: z.coerce.date(), updated_at: z.coerce.date(), updated_by: z.string(),
  }).parse(row);
  return AgentSchema.parse({
    id: value.id, slug: value.slug, displayName: value.display_name, description: value.description,
    ownerId: value.owner_id, lifecycle: value.lifecycle, supportedChannels: value.supported_channels,
    revision: value.revision, createdAt: value.created_at.toISOString(), updatedAt: value.updated_at.toISOString(),
    updatedBy: value.updated_by,
  });
}

function versionFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), agent_id: z.string(), version: z.string(), checksum: z.string(), snapshot: z.unknown(),
    notes: z.string(), status: z.string(), created_by: z.string(), approved_by: z.string().nullable(),
    published_by: z.string().nullable(), created_at: z.coerce.date(), submitted_at: z.coerce.date().nullable(),
    approved_at: z.coerce.date().nullable(), published_at: z.coerce.date().nullable(),
  }).parse(row);
  return AgentVersionSchema.parse({
    id: value.id, agentId: value.agent_id, version: value.version, checksum: value.checksum,
    snapshot: value.snapshot, notes: value.notes, status: value.status, createdBy: value.created_by,
    approvedBy: value.approved_by, publishedBy: value.published_by, createdAt: value.created_at.toISOString(),
    submittedAt: value.submitted_at?.toISOString() ?? null, approvedAt: value.approved_at?.toISOString() ?? null,
    publishedAt: value.published_at?.toISOString() ?? null,
  });
}

const DEPLOYMENT_SELECT = `
  deployment.environment, deployment.channel, deployment.agent_id, agent.slug AS agent_slug,
  deployment.version_id, version.version, version.checksum, version.snapshot,
  deployment.generation, deployment.deployed_by, deployment.deployed_at,
  deployment.rollback_from_version_id`;

function deploymentFromRow(row: unknown) {
  const value = z.object({
    environment: z.string(), channel: z.string(), agent_id: z.string(), agent_slug: z.string(),
    version_id: z.string(), version: z.string(), checksum: z.string(), snapshot: z.unknown(),
    generation: IntegerSchema, deployed_by: z.string(), deployed_at: z.coerce.date(),
    rollback_from_version_id: z.string().nullable(),
  }).parse(row);
  return AgentDeploymentSchema.parse({
    environment: value.environment, channel: value.channel, agentId: value.agent_id, agentSlug: value.agent_slug,
    versionId: value.version_id, version: value.version, checksum: value.checksum, snapshot: value.snapshot,
    generation: value.generation, deployedBy: value.deployed_by, deployedAt: value.deployed_at.toISOString(),
    rollbackFromVersionId: value.rollback_from_version_id,
  });
}

export function createPostgresAgentStore(sql: SqlExecutor): AgentStore {
  return {
    async listAgents(limit) {
      return (await sql.query(`SELECT * FROM chatbot_agents ORDER BY updated_at DESC LIMIT $1`, [limit])).map(agentFromRow);
    },
    async saveAgent(input) {
      const rows = await sql.query(
        `WITH updated AS (
           UPDATE chatbot_agents
           SET display_name = $3,
               description = $4,
               supported_channels = $6::jsonb,
               revision = revision + 1,
               updated_at = $7::timestamptz,
               updated_by = $5::uuid
           WHERE slug = $2 AND revision = $8 AND $8 > 0 AND lifecycle <> 'retired'
           RETURNING *
         ), inserted AS (
           INSERT INTO chatbot_agents
             (id, slug, display_name, description, owner_id, lifecycle, supported_channels,
              revision, created_at, updated_at, updated_by)
           SELECT $1::uuid, $2, $3, $4, $5::uuid, 'draft', $6::jsonb, 1,
                  $7::timestamptz, $7::timestamptz, $5::uuid
           WHERE $8 = 0
           ON CONFLICT (slug) DO NOTHING
           RETURNING *
         ), saved AS (
           SELECT * FROM updated UNION ALL SELECT * FROM inserted
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $9::uuid, $10::uuid, $5::uuid, 'agent.saved', 'agent', id, 'succeeded',
                  jsonb_build_object('slug', slug, 'revision', revision, 'channels', supported_channels), $7::timestamptz
           FROM saved
         ) SELECT * FROM saved`,
        [input.id, input.agent.slug, input.agent.displayName, input.agent.description, input.actor.id,
          JSON.stringify(input.agent.supportedChannels), input.now.toISOString(), input.agent.expectedRevision,
          randomUUID(), input.requestId],
      );
      return rows[0] ? agentFromRow(rows[0]) : null;
    },
    async retireAgent(input) {
      const rows = await sql.query(
        `WITH retired AS (
           UPDATE chatbot_agents AS agent
           SET lifecycle = 'retired', revision = revision + 1, updated_at = $3::timestamptz, updated_by = $2::uuid
           WHERE id = $1::uuid AND lifecycle <> 'retired'
             AND NOT EXISTS (SELECT 1 FROM chatbot_agent_deployments WHERE agent_id = agent.id)
           RETURNING *
         ), versions AS (
           UPDATE chatbot_agent_versions SET status = 'retired'
           WHERE agent_id IN (SELECT id FROM retired) AND status IN ('draft', 'approved')
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $4::uuid, $5::uuid, $2::uuid, 'agent.retired', 'agent', id, 'succeeded', '{}'::jsonb, $3::timestamptz
           FROM retired
         ) SELECT * FROM retired`,
        [input.agentId, input.actor.id, input.now.toISOString(), randomUUID(), input.requestId],
      );
      return rows[0] ? agentFromRow(rows[0]) : null;
    },
    async listVersions(agentId, limit) {
      return (await sql.query(
        `SELECT * FROM chatbot_agent_versions WHERE agent_id = $1::uuid ORDER BY created_at DESC LIMIT $2`,
        [agentId, limit],
      )).map(versionFromRow);
    },
    async versionById(versionId) {
      const rows = await sql.query(`SELECT * FROM chatbot_agent_versions WHERE id = $1::uuid`, [versionId]);
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async createVersion(input) {
      const rows = await sql.query(
        `WITH inserted AS (
           INSERT INTO chatbot_agent_versions
             (id, agent_id, version, checksum, snapshot, notes, status, created_by, created_at)
           SELECT $1::uuid, agent.id, $3, $4, $5::jsonb, $6, 'draft', $7::uuid, $8::timestamptz
           FROM chatbot_agents AS agent
           WHERE agent.id = $2::uuid AND agent.lifecycle <> 'retired'
             AND agent.supported_channels @> ($5::jsonb -> 'channels')
             AND EXISTS (
               SELECT 1 FROM chatbot_flow_versions AS flow_version
               WHERE flow_version.version = ($5::jsonb ->> 'flowVersion') AND flow_version.status = 'published'
             )
           ON CONFLICT (agent_id, version) DO NOTHING
           RETURNING *
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $9::uuid, $10::uuid, $7::uuid, 'agent_version.created', 'agent_version', id, 'succeeded',
                  jsonb_build_object('agentId', agent_id, 'version', version, 'checksum', checksum), $8::timestamptz
           FROM inserted
         ) SELECT * FROM inserted`,
        [input.id, input.agentId, input.version.version, input.checksum, JSON.stringify(input.version.snapshot),
          input.version.notes, input.actor.id, input.now.toISOString(), randomUUID(), input.requestId],
      );
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async submitVersion(input) {
      const rows = await sql.query(
        `WITH submitted AS (
           UPDATE chatbot_agent_versions
           SET status = 'pending_approval', submitted_at = $3::timestamptz
           WHERE id = $1::uuid AND status = 'draft'
           RETURNING *
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $4::uuid, $5::uuid, $2::uuid, 'agent_version.submitted', 'agent_version', id, 'succeeded',
                  jsonb_build_object('version', version, 'checksum', checksum), $3::timestamptz FROM submitted
         ) SELECT * FROM submitted`,
        [input.versionId, input.actor.id, input.now.toISOString(), randomUUID(), input.requestId],
      );
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async approveVersion(input) {
      const rows = await sql.query(
        `WITH approved AS (
           UPDATE chatbot_agent_versions
           SET status = 'approved', approved_by = $2::uuid, approved_at = $3::timestamptz
           WHERE id = $1::uuid AND status = 'pending_approval' AND created_by <> $2::uuid
           RETURNING *
         ), decision AS (
           INSERT INTO chatbot_agent_version_approvals (id, version_id, actor_id, decision, created_at)
           SELECT $4::uuid, id, $2::uuid, 'approved', $3::timestamptz FROM approved
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $5::uuid, $6::uuid, $2::uuid, 'agent_version.approved', 'agent_version', id, 'succeeded',
                  jsonb_build_object('version', version, 'checksum', checksum), $3::timestamptz FROM approved
         ) SELECT * FROM approved`,
        [input.versionId, input.actor.id, input.now.toISOString(), input.approvalId, randomUUID(), input.requestId],
      );
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async deployVersion(input) {
      const rows = await sql.query(
        `WITH source AS (
           SELECT version.* FROM chatbot_agent_versions AS version
           JOIN chatbot_agents AS agent ON agent.id = version.agent_id
           WHERE version.id = $1::uuid AND version.status IN ('approved', 'published')
             AND agent.lifecycle <> 'retired' AND version.snapshot->'channels' ? $3
         ), deployed AS (
           INSERT INTO chatbot_agent_deployments
             (environment, channel, agent_id, version_id, generation, deployed_by, deployed_at, rollback_from_version_id)
           SELECT $2, $3, agent_id, id, 1, $4::uuid, $5::timestamptz, NULL FROM source
           ON CONFLICT (environment, channel) DO UPDATE
           SET agent_id = EXCLUDED.agent_id,
               version_id = EXCLUDED.version_id,
               generation = chatbot_agent_deployments.generation + 1,
               deployed_by = EXCLUDED.deployed_by,
               deployed_at = EXCLUDED.deployed_at,
               rollback_from_version_id = chatbot_agent_deployments.version_id
           WHERE chatbot_agent_deployments.version_id <> EXCLUDED.version_id
           RETURNING *
         ), published AS (
           UPDATE chatbot_agent_versions AS version
           SET status = 'published', published_by = COALESCE(published_by, $4::uuid),
               published_at = COALESCE(published_at, $5::timestamptz)
           FROM deployed WHERE version.id = deployed.version_id
         ), activated AS (
           UPDATE chatbot_agents AS agent SET lifecycle = 'active', updated_at = $5::timestamptz, updated_by = $4::uuid
           FROM deployed WHERE agent.id = deployed.agent_id AND agent.lifecycle = 'draft'
         ), history AS (
           INSERT INTO chatbot_agent_deployment_history
             (id, environment, channel, agent_id, version_id, generation, action, actor_id, reason, created_at)
           SELECT $6::uuid, environment, channel, agent_id, version_id, generation, 'deploy', $4::uuid,
                  'Approved version deployed', $5::timestamptz FROM deployed
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $7::uuid, $8::uuid, $4::uuid, 'agent_version.deployed', 'agent_version', version_id, 'succeeded',
                  jsonb_build_object('environment', environment, 'channel', channel, 'generation', generation), $5::timestamptz
           FROM deployed
         )
         SELECT ${DEPLOYMENT_SELECT}
         FROM deployed AS deployment
         JOIN chatbot_agents AS agent ON agent.id = deployment.agent_id
         JOIN chatbot_agent_versions AS version ON version.id = deployment.version_id`,
        [input.versionId, input.deployment.environment, input.deployment.channel, input.actor.id,
          input.now.toISOString(), input.historyId, randomUUID(), input.requestId],
      );
      return rows[0] ? deploymentFromRow(rows[0]) : null;
    },
    async listDeployments() {
      const rows = await sql.query(
        `SELECT ${DEPLOYMENT_SELECT}
         FROM chatbot_agent_deployments AS deployment
         JOIN chatbot_agents AS agent ON agent.id = deployment.agent_id
         JOIN chatbot_agent_versions AS version ON version.id = deployment.version_id
         ORDER BY deployment.environment, deployment.channel`,
      );
      return rows.map(deploymentFromRow);
    },
    async rollbackDeployment(input) {
      const rows = await sql.query(
        `WITH target AS (
           SELECT current.environment, current.channel, current.agent_id, current.version_id AS current_version_id,
                  target.id AS target_version_id
           FROM chatbot_agent_deployments AS current
           JOIN chatbot_agent_versions AS target ON target.id = $3::uuid AND target.agent_id = current.agent_id
           WHERE current.environment = $1 AND current.channel = $2 AND current.version_id <> target.id
             AND target.status = 'published'
             AND EXISTS (
               SELECT 1 FROM chatbot_agent_deployment_history AS history
               WHERE history.environment = current.environment AND history.channel = current.channel
                 AND history.version_id = target.id
             )
         ), rolled_back AS (
           UPDATE chatbot_agent_deployments AS deployment
           SET version_id = target.target_version_id,
               generation = deployment.generation + 1,
               deployed_by = $4::uuid,
               deployed_at = $5::timestamptz,
               rollback_from_version_id = target.current_version_id
           FROM target
           WHERE deployment.environment = target.environment AND deployment.channel = target.channel
           RETURNING deployment.*
         ), history AS (
           INSERT INTO chatbot_agent_deployment_history
             (id, environment, channel, agent_id, version_id, generation, action, actor_id, reason, created_at)
           SELECT $6::uuid, environment, channel, agent_id, version_id, generation, 'rollback', $4::uuid, $7, $5::timestamptz
           FROM rolled_back
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $8::uuid, $9::uuid, $4::uuid, 'agent_deployment.rolled_back', 'agent_version', version_id, 'succeeded',
                  jsonb_build_object('environment', environment, 'channel', channel, 'generation', generation, 'reason', $7),
                  $5::timestamptz FROM rolled_back
         )
         SELECT ${DEPLOYMENT_SELECT}
         FROM rolled_back AS deployment
         JOIN chatbot_agents AS agent ON agent.id = deployment.agent_id
         JOIN chatbot_agent_versions AS version ON version.id = deployment.version_id`,
        [input.rollback.environment, input.rollback.channel, input.rollback.targetVersionId, input.actor.id,
          input.now.toISOString(), input.historyId, input.rollback.reason, randomUUID(), input.requestId],
      );
      return rows[0] ? deploymentFromRow(rows[0]) : null;
    },
    async resolveDeployment(environment, channel) {
      const rows = await sql.query(
        `SELECT ${DEPLOYMENT_SELECT}
         FROM chatbot_agent_deployments AS deployment
         JOIN chatbot_agents AS agent ON agent.id = deployment.agent_id
         JOIN chatbot_agent_versions AS version ON version.id = deployment.version_id
         WHERE deployment.environment = $1 AND deployment.channel = $2
           AND agent.lifecycle = 'active' AND version.status = 'published'`,
        [environment, channel],
      );
      return rows[0] ? deploymentFromRow(rows[0]) : null;
    },
  };
}

let store: AgentStore | null = null;
export function getAgentStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresAgentStore(getSqlExecutor(environment));
  return store;
}
