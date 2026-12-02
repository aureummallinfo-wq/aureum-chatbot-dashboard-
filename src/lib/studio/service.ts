import { createHash, randomUUID } from "node:crypto";
import {
  CreateReleaseInputSchema,
  StudioDocumentInputSchema,
  StudioIntegrationInputSchema,
  roleHasPermission,
  type StudioPermission,
  type StudioPrincipal,
  type StudioStore,
} from "@/lib/studio/contracts";

export class StudioConflictError extends Error {}
export class StudioValidationError extends Error {}

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalValue(item)]),
    );
  }
  return value;
}

export function canonicalJson(value: unknown) {
  return JSON.stringify(canonicalValue(value));
}

export function contentChecksum(value: unknown) {
  return createHash("sha256").update(canonicalJson(value), "utf8").digest("hex");
}

const FORBIDDEN_SETTING_KEY = /(secret|password|token|authorization|api[-_]?key|private[-_]?key)/i;

export function integrationSettingsAreNonSecret(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(integrationSettingsAreNonSecret);
  if (!value || typeof value !== "object") return true;
  return Object.entries(value as Record<string, unknown>).every(
    ([key, item]) => !FORBIDDEN_SETTING_KEY.test(key) && integrationSettingsAreNonSecret(item),
  );
}

function requirePermission(actor: StudioPrincipal, permission: StudioPermission) {
  if (!roleHasPermission(actor.role, permission)) throw new StudioValidationError("permission_denied");
}

export function createStudioService(options: {
  store: StudioStore;
  now?: () => Date;
  id?: () => string;
}) {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? randomUUID;

  return {
    listDocuments(actor: StudioPrincipal, limit = 50) {
      requirePermission(actor, "documents.read");
      return options.store.listDocuments(Math.min(Math.max(limit, 1), 100));
    },

    async saveDocument(actor: StudioPrincipal, raw: unknown, requestId = id()) {
      requirePermission(actor, "documents.write");
      const document = StudioDocumentInputSchema.parse(raw);
      const serialized = canonicalJson(document.content);
      if (Buffer.byteLength(serialized, "utf8") > 64 * 1024) throw new StudioValidationError("document_too_large");
      const result = await options.store.saveDocument({
        actor,
        requestId,
        document,
        checksum: contentChecksum(document.content),
        now: now(),
      });
      if (!result) throw new StudioConflictError("document_revision_conflict");
      return result;
    },

    listReleases(actor: StudioPrincipal, limit = 50) {
      requirePermission(actor, "releases.read");
      return options.store.listReleases(Math.min(Math.max(limit, 1), 100));
    },

    async createRelease(actor: StudioPrincipal, raw: unknown, requestId = id()) {
      requirePermission(actor, "releases.create");
      const release = CreateReleaseInputSchema.parse(raw);
      const result = await options.store.createRelease({ actor, requestId, release, id: id(), now: now() });
      if (!result) throw new StudioConflictError("release_source_conflict");
      return result;
    },

    async approveRelease(actor: StudioPrincipal, releaseId: string, requestId = id()) {
      requirePermission(actor, "releases.approve");
      const result = await options.store.approveRelease({ actor, requestId, releaseId, id: id(), now: now() });
      if (!result) throw new StudioConflictError("release_approval_conflict");
      return result;
    },

    async publishRelease(actor: StudioPrincipal, releaseId: string, requestId = id()) {
      requirePermission(actor, "releases.publish");
      const result = await options.store.publishRelease({ actor, requestId, releaseId, now: now() });
      if (!result) throw new StudioConflictError("release_publish_conflict");
      return result;
    },

    listIntegrations(actor: StudioPrincipal, limit = 50) {
      requirePermission(actor, "integrations.read");
      return options.store.listIntegrations(Math.min(Math.max(limit, 1), 100));
    },

    async saveIntegration(actor: StudioPrincipal, raw: unknown, requestId = id()) {
      requirePermission(actor, "integrations.write");
      const integration = StudioIntegrationInputSchema.parse(raw);
      if (!integrationSettingsAreNonSecret(integration.settings)) {
        throw new StudioValidationError("integration_settings_contain_secret_material");
      }
      if (Buffer.byteLength(canonicalJson(integration.settings), "utf8") > 16 * 1024) {
        throw new StudioValidationError("integration_settings_too_large");
      }
      const result = await options.store.saveIntegration({ actor, requestId, integration, id: id(), now: now() });
      if (!result) throw new StudioConflictError("integration_revision_conflict");
      return result;
    },

    listAudit(actor: StudioPrincipal, limit = 100) {
      requirePermission(actor, "audit.read");
      return options.store.listAudit(Math.min(Math.max(limit, 1), 200));
    },
  };
}
