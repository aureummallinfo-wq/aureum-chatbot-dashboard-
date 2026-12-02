import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import { FlowSchema, FlowVersionSchema, type FlowStore } from "@/lib/flows/contracts";

const IntegerSchema = z.union([z.number(), z.string().regex(/^\d+$/)]).transform(Number);
function flowFromRow(row: unknown) {
  const value = z.object({ id: z.string(), slug: z.string(), display_name: z.string(), description: z.string(), owner_id: z.string(), lifecycle: z.string(), revision: IntegerSchema, created_at: z.coerce.date(), updated_at: z.coerce.date(), updated_by: z.string() }).parse(row);
  return FlowSchema.parse({ id: value.id, slug: value.slug, displayName: value.display_name, description: value.description, ownerId: value.owner_id, lifecycle: value.lifecycle, revision: value.revision, createdAt: value.created_at.toISOString(), updatedAt: value.updated_at.toISOString(), updatedBy: value.updated_by });
}
function versionFromRow(row: unknown) {
  const value = z.object({ id: z.string(), flow_id: z.string(), version: z.string(), graph_checksum: z.string(), compiled_checksum: z.string(), graph: z.unknown(), compiled_snapshot: z.unknown(), validation_report: z.unknown(), notes: z.string(), status: z.string(), created_by: z.string(), approved_by: z.string().nullable(), published_by: z.string().nullable(), created_at: z.coerce.date(), approved_at: z.coerce.date().nullable(), published_at: z.coerce.date().nullable() }).parse(row);
  return FlowVersionSchema.parse({ id: value.id, flowId: value.flow_id, version: value.version, graphChecksum: value.graph_checksum, compiledChecksum: value.compiled_checksum, graph: value.graph, compiled: value.compiled_snapshot, validation: value.validation_report, notes: value.notes, status: value.status, createdBy: value.created_by, approvedBy: value.approved_by, publishedBy: value.published_by, createdAt: value.created_at.toISOString(), approvedAt: value.approved_at?.toISOString() ?? null, publishedAt: value.published_at?.toISOString() ?? null });
}

export function createPostgresFlowStore(sql: SqlExecutor): FlowStore {
  return {
    async listFlows(limit) { return (await sql.query(`SELECT * FROM chatbot_flows ORDER BY updated_at DESC LIMIT $1`, [limit])).map(flowFromRow); },
    async saveFlow(input) {
      const rows = await sql.query(
        `WITH updated AS (
           UPDATE chatbot_flows SET display_name = $3, description = $4, revision = revision + 1, updated_at = $6::timestamptz, updated_by = $5::uuid
           WHERE slug = $2 AND revision = $7 AND $7 > 0 AND lifecycle <> 'retired' RETURNING *
         ), inserted AS (
           INSERT INTO chatbot_flows (id, slug, display_name, description, owner_id, lifecycle, revision, created_at, updated_at, updated_by)
           SELECT $1::uuid, $2, $3, $4, $5::uuid, 'draft', 1, $6::timestamptz, $6::timestamptz, $5::uuid
           WHERE $7 = 0 ON CONFLICT (slug) DO NOTHING RETURNING *
         ), saved AS (SELECT * FROM updated UNION ALL SELECT * FROM inserted), audited AS (
           INSERT INTO chatbot_studio_audit_log (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $8::uuid, $9::uuid, $5::uuid, 'flow.saved', 'flow', id, 'succeeded', jsonb_build_object('slug', slug, 'revision', revision), $6::timestamptz FROM saved
         ) SELECT * FROM saved`,
        [input.id, input.flow.slug, input.flow.displayName, input.flow.description, input.actor.id, input.now.toISOString(), input.flow.expectedRevision, randomUUID(), input.requestId],
      );
      return rows[0] ? flowFromRow(rows[0]) : null;
    },
    async listVersions(flowId, limit) { return (await sql.query(`SELECT * FROM chatbot_flow_versions WHERE flow_id = $1::uuid ORDER BY created_at DESC LIMIT $2`, [flowId, limit])).map(versionFromRow); },
    async createVersion(input) {
      const rows = await sql.query(
        `WITH inserted AS (
           INSERT INTO chatbot_flow_versions (id, flow_id, version, graph_checksum, compiled_checksum, graph, compiled_snapshot, validation_report, notes, status, created_by, created_at)
           SELECT $1::uuid, flow.id, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, 'validated', $10::uuid, $11::timestamptz
           FROM chatbot_flows AS flow WHERE flow.id = $2::uuid AND flow.lifecycle <> 'retired'
           ON CONFLICT (version) DO NOTHING RETURNING *
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $12::uuid, $13::uuid, $10::uuid, 'flow_version.compiled', 'flow_version', id, 'succeeded', jsonb_build_object('version', version, 'graphChecksum', graph_checksum, 'compiledChecksum', compiled_checksum), $11::timestamptz FROM inserted
         ) SELECT * FROM inserted`,
        [input.id, input.flowId, input.version.version, input.graphChecksum, input.compiled.checksum, JSON.stringify(input.version.graph), JSON.stringify(input.compiled), JSON.stringify(input.validation), input.version.notes, input.actor.id, input.now.toISOString(), randomUUID(), input.requestId],
      );
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async approveVersion(input) {
      const rows = await sql.query(
        `WITH approved AS (
           UPDATE chatbot_flow_versions SET status = 'approved', approved_by = $2::uuid, approved_at = $3::timestamptz
           WHERE id = $1::uuid AND status = 'validated' AND created_by <> $2::uuid AND (validation_report->>'valid')::boolean = TRUE RETURNING *
         ), decision AS (
           INSERT INTO chatbot_flow_version_approvals (id, version_id, actor_id, decision, created_at)
           SELECT $4::uuid, id, $2::uuid, 'approved', $3::timestamptz FROM approved
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $5::uuid, $6::uuid, $2::uuid, 'flow_version.approved', 'flow_version', id, 'succeeded', jsonb_build_object('version', version, 'compiledChecksum', compiled_checksum), $3::timestamptz FROM approved
         ) SELECT * FROM approved`,
        [input.versionId, input.actor.id, input.now.toISOString(), input.approvalId, randomUUID(), input.requestId],
      );
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async publishVersion(input) {
      const rows = await sql.query(
        `WITH published AS (
           UPDATE chatbot_flow_versions SET status = 'published', published_by = $2::uuid, published_at = $3::timestamptz
           WHERE id = $1::uuid AND status = 'approved' RETURNING *
         ), activated AS (
           UPDATE chatbot_flows AS flow SET lifecycle = 'active', updated_at = $3::timestamptz, updated_by = $2::uuid
           FROM published WHERE flow.id = published.flow_id AND flow.lifecycle = 'draft'
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $4::uuid, $5::uuid, $2::uuid, 'flow_version.published', 'flow_version', id, 'succeeded', jsonb_build_object('version', version, 'compiledChecksum', compiled_checksum), $3::timestamptz FROM published
         ) SELECT * FROM published`,
        [input.versionId, input.actor.id, input.now.toISOString(), randomUUID(), input.requestId],
      );
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async versionByVersion(version) {
      const rows = await sql.query(`SELECT * FROM chatbot_flow_versions WHERE version = $1`, [version]);
      return rows[0] ? versionFromRow(rows[0]) : null;
    },
    async listPublishedVersionNames() {
      const rows = await sql.query(`SELECT version FROM chatbot_flow_versions WHERE status = 'published' ORDER BY version`);
      return rows.map((row) => z.object({ version: z.string() }).parse(row).version);
    },
  };
}
let store: FlowStore | null = null;
export function getFlowStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresFlowStore(getSqlExecutor(environment));
  return store;
}
