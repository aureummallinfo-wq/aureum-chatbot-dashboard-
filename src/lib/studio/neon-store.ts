import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getSqlExecutor, type SqlExecutor } from "@/lib/db/neon";
import {
  StudioAuditEntrySchema,
  StudioDocumentSchema,
  StudioIntegrationSchema,
  StudioPrincipalSchema,
  StudioReleaseSchema,
  type StudioStore,
} from "@/lib/studio/contracts";

const IntegerSchema = z.union([z.number(), z.string().regex(/^\d+$/)]).transform(Number);

function principalFromRow(row: unknown) {
  const value = z.object({ id: z.string(), email: z.string(), display_name: z.string(), role: z.string(), status: z.string() }).parse(row);
  return StudioPrincipalSchema.parse({ id: value.id, email: value.email, displayName: value.display_name, role: value.role, status: value.status });
}

function documentFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), kind: z.string(), slug: z.string(), title: z.string(), current_revision: IntegerSchema,
    checksum: z.string(), status: z.string(), updated_at: z.coerce.date(), updated_by: z.string(),
  }).parse(row);
  return StudioDocumentSchema.parse({
    id: value.id, kind: value.kind, slug: value.slug, title: value.title,
    currentRevision: value.current_revision, checksum: value.checksum, status: value.status,
    updatedAt: value.updated_at.toISOString(), updatedBy: value.updated_by,
  });
}

function releaseFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), document_id: z.string(), revision: IntegerSchema, version: z.string(), checksum: z.string(),
    status: z.string(), created_by: z.string(), approved_by: z.string().nullable(), published_by: z.string().nullable(),
    created_at: z.coerce.date(), approved_at: z.coerce.date().nullable(), published_at: z.coerce.date().nullable(),
  }).parse(row);
  return StudioReleaseSchema.parse({
    id: value.id, documentId: value.document_id, revision: value.revision, version: value.version,
    checksum: value.checksum, status: value.status, createdBy: value.created_by,
    approvedBy: value.approved_by, publishedBy: value.published_by,
    createdAt: value.created_at.toISOString(), approvedAt: value.approved_at?.toISOString() ?? null,
    publishedAt: value.published_at?.toISOString() ?? null,
  });
}

function integrationFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), integration_key: z.string(), display_name: z.string(), kind: z.string(), status: z.string(),
    endpoint_origin: z.string().nullable(), secret_ref: z.string().nullable(), revision: IntegerSchema,
    updated_at: z.coerce.date(), updated_by: z.string(),
  }).parse(row);
  return StudioIntegrationSchema.parse({
    id: value.id, key: value.integration_key, displayName: value.display_name, kind: value.kind,
    status: value.status, endpointOrigin: value.endpoint_origin, secretRef: value.secret_ref,
    revision: value.revision, updatedAt: value.updated_at.toISOString(), updatedBy: value.updated_by,
  });
}

function auditFromRow(row: unknown) {
  const value = z.object({
    id: z.string(), request_id: z.string(), actor_id: z.string(), action: z.string(), resource_type: z.string(),
    resource_id: z.string(), outcome: z.string(), metadata: z.record(z.string(), z.unknown()), occurred_at: z.coerce.date(),
  }).parse(row);
  return StudioAuditEntrySchema.parse({
    id: value.id, requestId: value.request_id, actorId: value.actor_id, action: value.action,
    resourceType: value.resource_type, resourceId: value.resource_id, outcome: value.outcome,
    metadata: value.metadata, occurredAt: value.occurred_at.toISOString(),
  });
}

export function createPostgresStudioStore(sql: SqlExecutor): StudioStore {
  return {
    async principalByKeyHash(keyHash) {
      const rows = await sql.query(
        `SELECT principal.id, principal.email, principal.display_name, principal.role, principal.status
         FROM chatbot_admin_api_keys AS api_key
         JOIN chatbot_admin_principals AS principal ON principal.id = api_key.principal_id
         WHERE api_key.key_hash = $1 AND api_key.revoked_at IS NULL
           AND api_key.expires_at > NOW() AND principal.status = 'active'`,
        [keyHash],
      );
      return rows[0] ? principalFromRow(rows[0]) : null;
    },

    async listDocuments(limit) {
      const rows = await sql.query(
        `SELECT * FROM chatbot_studio_documents ORDER BY updated_at DESC LIMIT $1`,
        [limit],
      );
      return rows.map(documentFromRow);
    },

    async saveDocument(input) {
      const documentId = randomUUID();
      const revisionId = randomUUID();
      const auditId = randomUUID();
      const rows = await sql.query(
        `WITH upserted AS (
           INSERT INTO chatbot_studio_documents
             (id, kind, slug, title, current_revision, checksum, status, updated_by, created_at, updated_at)
           SELECT $1::uuid, $2, $3, $4, 1, $5, 'draft', $6::uuid, $7::timestamptz, $7::timestamptz
           WHERE $8 = 0
           ON CONFLICT (slug) DO UPDATE
           SET kind = EXCLUDED.kind,
               title = EXCLUDED.title,
               current_revision = chatbot_studio_documents.current_revision + 1,
               checksum = EXCLUDED.checksum,
               status = 'draft',
               updated_by = EXCLUDED.updated_by,
               updated_at = EXCLUDED.updated_at
           WHERE chatbot_studio_documents.current_revision = $8
           RETURNING *
         ), revision AS (
           INSERT INTO chatbot_studio_document_revisions
             (id, document_id, revision, content, checksum, created_by, created_at)
           SELECT $9::uuid, id, current_revision, $10::jsonb, checksum, $6::uuid, $7::timestamptz FROM upserted
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $11::uuid, $12::uuid, $6::uuid, 'document.saved', 'studio_document', id, 'succeeded',
                  jsonb_build_object('slug', slug, 'kind', kind, 'revision', current_revision, 'checksum', checksum),
                  $7::timestamptz
           FROM upserted
         )
         SELECT * FROM upserted`,
        [
          documentId, input.document.kind, input.document.slug, input.document.title, input.checksum,
          input.actor.id, input.now.toISOString(), input.document.expectedRevision, revisionId,
          JSON.stringify(input.document.content), auditId, input.requestId,
        ],
      );
      return rows[0] ? documentFromRow(rows[0]) : null;
    },

    async listReleases(limit) {
      const rows = await sql.query(`SELECT * FROM chatbot_studio_releases ORDER BY created_at DESC LIMIT $1`, [limit]);
      return rows.map(releaseFromRow);
    },

    async createRelease(input) {
      const auditId = randomUUID();
      const rows = await sql.query(
        `WITH source AS (
           SELECT document.id AS document_id, revision.revision, revision.content, revision.checksum
           FROM chatbot_studio_documents AS document
           JOIN chatbot_studio_document_revisions AS revision
             ON revision.document_id = document.id AND revision.revision = $3
           WHERE document.id = $2::uuid AND document.current_revision = $3
         ), inserted AS (
           INSERT INTO chatbot_studio_releases
             (id, document_id, revision, version, checksum, content_snapshot, notes, status, created_by, created_at)
           SELECT $1::uuid, document_id, revision, $4, checksum, content, $5, 'pending_approval', $6::uuid, $7::timestamptz
           FROM source
           ON CONFLICT (version) DO NOTHING
           RETURNING *
         ), document_updated AS (
           UPDATE chatbot_studio_documents AS document
           SET status = 'pending_approval', updated_by = $6::uuid, updated_at = $7::timestamptz
           FROM inserted WHERE document.id = inserted.document_id
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $8::uuid, $9::uuid, $6::uuid, 'release.created', 'studio_release', id, 'succeeded',
                  jsonb_build_object('version', version, 'documentId', document_id, 'revision', revision, 'checksum', checksum),
                  $7::timestamptz FROM inserted
         )
         SELECT * FROM inserted`,
        [
          input.id, input.release.documentId, input.release.revision, input.release.version,
          input.release.notes, input.actor.id, input.now.toISOString(), auditId, input.requestId,
        ],
      );
      return rows[0] ? releaseFromRow(rows[0]) : null;
    },

    async approveRelease(input) {
      const auditId = randomUUID();
      const rows = await sql.query(
        `WITH eligible AS (
           SELECT * FROM chatbot_studio_releases
           WHERE id = $1::uuid AND status = 'pending_approval' AND created_by <> $2::uuid
         ), approval AS (
           INSERT INTO chatbot_studio_release_approvals (id, release_id, actor_id, decision, created_at)
           SELECT $3::uuid, id, $2::uuid, 'approved', $4::timestamptz FROM eligible
           ON CONFLICT (release_id, actor_id) DO NOTHING
           RETURNING release_id
         ), updated AS (
           UPDATE chatbot_studio_releases AS release
           SET status = 'approved', approved_by = $2::uuid, approved_at = $4::timestamptz
           FROM approval WHERE release.id = approval.release_id
           RETURNING release.*
         ), document_updated AS (
           UPDATE chatbot_studio_documents AS document
           SET status = 'approved', updated_by = $2::uuid, updated_at = $4::timestamptz
           FROM updated WHERE document.id = updated.document_id AND document.current_revision = updated.revision
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $5::uuid, $6::uuid, $2::uuid, 'release.approved', 'studio_release', id, 'succeeded',
                  jsonb_build_object('version', version, 'checksum', checksum), $4::timestamptz FROM updated
         )
         SELECT * FROM updated`,
        [input.releaseId, input.actor.id, input.id, input.now.toISOString(), auditId, input.requestId],
      );
      return rows[0] ? releaseFromRow(rows[0]) : null;
    },

    async publishRelease(input) {
      const auditId = randomUUID();
      const rows = await sql.query(
        `WITH eligible AS (
           SELECT release.*
           FROM chatbot_studio_releases AS release
           JOIN chatbot_studio_documents AS document ON document.id = release.document_id
           WHERE release.id = $1::uuid AND release.status = 'approved'
             AND document.current_revision = release.revision
         ), updated AS (
           UPDATE chatbot_studio_releases AS release
           SET status = 'published', published_by = $2::uuid, published_at = $3::timestamptz
           FROM eligible WHERE release.id = eligible.id
           RETURNING release.*
         ), document_updated AS (
           UPDATE chatbot_studio_documents AS document
           SET status = 'published', updated_by = $2::uuid, updated_at = $3::timestamptz
           FROM updated WHERE document.id = updated.document_id AND document.current_revision = updated.revision
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $4::uuid, $5::uuid, $2::uuid, 'release.published', 'studio_release', id, 'succeeded',
                  jsonb_build_object('version', version, 'checksum', checksum), $3::timestamptz FROM updated
         )
         SELECT * FROM updated`,
        [input.releaseId, input.actor.id, input.now.toISOString(), auditId, input.requestId],
      );
      return rows[0] ? releaseFromRow(rows[0]) : null;
    },

    async listIntegrations(limit) {
      const rows = await sql.query(`SELECT * FROM chatbot_studio_integrations ORDER BY integration_key LIMIT $1`, [limit]);
      return rows.map(integrationFromRow);
    },

    async saveIntegration(input) {
      const auditId = randomUUID();
      const rows = await sql.query(
        `WITH upserted AS (
           INSERT INTO chatbot_studio_integrations
             (id, integration_key, display_name, kind, status, endpoint_origin, secret_ref, settings, revision,
              updated_by, created_at, updated_at)
           SELECT $1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb, 1, $9::uuid, $10::timestamptz, $10::timestamptz
           WHERE $11 = 0
           ON CONFLICT (integration_key) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               kind = EXCLUDED.kind,
               status = EXCLUDED.status,
               endpoint_origin = EXCLUDED.endpoint_origin,
               secret_ref = EXCLUDED.secret_ref,
               settings = EXCLUDED.settings,
               revision = chatbot_studio_integrations.revision + 1,
               updated_by = EXCLUDED.updated_by,
               updated_at = EXCLUDED.updated_at
           WHERE chatbot_studio_integrations.revision = $11
           RETURNING *
         ), audited AS (
           INSERT INTO chatbot_studio_audit_log
             (id, request_id, actor_id, action, resource_type, resource_id, outcome, metadata, occurred_at)
           SELECT $12::uuid, $13::uuid, $9::uuid, 'integration.saved', 'studio_integration', id, 'succeeded',
                  jsonb_build_object('key', integration_key, 'kind', kind, 'status', status, 'revision', revision, 'secretRef', secret_ref),
                  $10::timestamptz FROM upserted
         )
         SELECT * FROM upserted`,
        [
          input.id, input.integration.key, input.integration.displayName, input.integration.kind,
          input.integration.status, input.integration.endpointOrigin, input.integration.secretRef,
          JSON.stringify(input.integration.settings), input.actor.id, input.now.toISOString(),
          input.integration.expectedRevision, auditId, input.requestId,
        ],
      );
      return rows[0] ? integrationFromRow(rows[0]) : null;
    },

    async listAudit(limit) {
      const rows = await sql.query(`SELECT * FROM chatbot_studio_audit_log ORDER BY occurred_at DESC LIMIT $1`, [limit]);
      return rows.map(auditFromRow);
    },
  };
}

let store: StudioStore | null = null;

export function getStudioStore(environment: NodeJS.ProcessEnv = process.env) {
  if (!store) store = createPostgresStudioStore(getSqlExecutor(environment));
  return store;
}
