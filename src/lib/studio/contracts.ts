import { z } from "zod";

export const AI_STUDIO_VERSION = "aureum-ai-studio-2026-11-30.v3" as const;

export const STUDIO_ROLES = [
  "super_admin",
  "ai_manager",
  "content_editor",
  "release_approver",
  "integration_manager",
  "auditor",
] as const;
export const StudioRoleSchema = z.enum(STUDIO_ROLES);
export type StudioRole = z.infer<typeof StudioRoleSchema>;

export const STUDIO_PERMISSIONS = [
  "studio.read",
  "conversations.read",
  "voice.read",
  "analytics.read",
  "tools.read",
  "tools.execute",
  "qa.read",
  "qa.run",
  "documents.read",
  "documents.write",
  "releases.read",
  "releases.create",
  "releases.approve",
  "releases.publish",
  "integrations.read",
  "integrations.write",
  "audit.read",
  "principals.manage",
  "agents.read",
  "agents.write",
  "agents.approve",
  "agents.deploy",
  "flows.read",
  "flows.write",
  "flows.approve",
  "flows.publish",
] as const;
export const StudioPermissionSchema = z.enum(STUDIO_PERMISSIONS);
export type StudioPermission = z.infer<typeof StudioPermissionSchema>;

export const ROLE_PERMISSIONS: Record<StudioRole, readonly StudioPermission[]> = {
  super_admin: STUDIO_PERMISSIONS,
  ai_manager: [
    "studio.read", "conversations.read", "voice.read", "analytics.read", "tools.read", "tools.execute", "qa.read", "qa.run", "documents.read", "documents.write", "releases.read",
    "releases.create", "releases.publish", "integrations.read", "audit.read",
    "agents.read", "agents.write", "agents.deploy",
    "flows.read", "flows.write", "flows.publish",
  ],
  content_editor: ["studio.read", "qa.read", "documents.read", "documents.write", "releases.read", "releases.create", "agents.read", "agents.write", "flows.read", "flows.write"],
  release_approver: ["studio.read", "qa.read", "documents.read", "releases.read", "releases.approve", "audit.read", "agents.read", "agents.approve", "flows.read", "flows.approve"],
  integration_manager: ["studio.read", "voice.read", "tools.read", "tools.execute", "qa.read", "integrations.read", "integrations.write", "audit.read"],
  auditor: ["studio.read", "conversations.read", "voice.read", "analytics.read", "tools.read", "qa.read", "documents.read", "releases.read", "integrations.read", "audit.read", "agents.read", "flows.read"],
};

export function roleHasPermission(role: StudioRole, permission: StudioPermission) {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const StudioPrincipalSchema = z.object({
  id: z.uuid(),
  email: z.email().max(190),
  displayName: z.string().trim().min(2).max(120),
  role: StudioRoleSchema,
  status: z.enum(["active", "disabled"]),
});
export type StudioPrincipal = z.infer<typeof StudioPrincipalSchema>;

export const StudioDocumentKindSchema = z.enum(["knowledge_base", "response_policy", "system_prompt"]);
export const StudioDocumentInputSchema = z.object({
  kind: StudioDocumentKindSchema,
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{2,79}$/),
  title: z.string().trim().min(3).max(160),
  expectedRevision: z.number().int().nonnegative(),
  content: z.record(z.string(), z.unknown()),
});
export type StudioDocumentInput = z.infer<typeof StudioDocumentInputSchema>;

export const StudioDocumentSchema = z.object({
  id: z.uuid(),
  kind: StudioDocumentKindSchema,
  slug: z.string(),
  title: z.string(),
  currentRevision: z.number().int().positive(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  status: z.enum(["draft", "pending_approval", "approved", "published"]),
  updatedAt: z.iso.datetime(),
  updatedBy: z.uuid(),
});
export type StudioDocument = z.infer<typeof StudioDocumentSchema>;

export const CreateReleaseInputSchema = z.object({
  documentId: z.uuid(),
  revision: z.number().int().positive(),
  version: z.string().trim().regex(/^[a-z0-9][a-z0-9._-]{2,79}$/),
  notes: z.string().trim().max(1_000).default(""),
});
export type CreateReleaseInput = z.infer<typeof CreateReleaseInputSchema>;

export const StudioReleaseSchema = z.object({
  id: z.uuid(),
  documentId: z.uuid(),
  revision: z.number().int().positive(),
  version: z.string(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  status: z.enum(["pending_approval", "approved", "published", "rejected"]),
  createdBy: z.uuid(),
  approvedBy: z.uuid().nullable(),
  publishedBy: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  approvedAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
});
export type StudioRelease = z.infer<typeof StudioReleaseSchema>;

const HttpsOriginSchema = z.string().trim().transform((value, context) => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.origin !== value || url.pathname !== "/") {
      context.addIssue({ code: "custom", message: "An exact HTTPS origin is required." });
      return z.NEVER;
    }
    return url.origin;
  } catch {
    context.addIssue({ code: "custom", message: "An exact HTTPS origin is required." });
    return z.NEVER;
  }
}).nullable();

export const StudioIntegrationInputSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9_-]{2,62}$/),
  displayName: z.string().trim().min(2).max(120),
  kind: z.enum(["channel", "crm", "ai_provider", "vector_store", "notification"]),
  status: z.enum(["planned", "configured", "disabled"]),
  endpointOrigin: HttpsOriginSchema,
  secretRef: z.string().trim().regex(/^[A-Z][A-Z0-9_]{2,127}$/).nullable(),
  expectedRevision: z.number().int().nonnegative(),
  settings: z.record(z.string(), z.unknown()).default({}),
});
export type StudioIntegrationInput = z.infer<typeof StudioIntegrationInputSchema>;

export const StudioIntegrationSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  displayName: z.string(),
  kind: z.string(),
  status: z.string(),
  endpointOrigin: z.string().nullable(),
  secretRef: z.string().nullable(),
  revision: z.number().int().positive(),
  updatedAt: z.iso.datetime(),
  updatedBy: z.uuid(),
});
export type StudioIntegration = z.infer<typeof StudioIntegrationSchema>;

export const StudioAuditEntrySchema = z.object({
  id: z.uuid(),
  requestId: z.uuid(),
  actorId: z.uuid(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.uuid(),
  outcome: z.enum(["succeeded", "denied", "failed"]),
  metadata: z.record(z.string(), z.unknown()),
  occurredAt: z.iso.datetime(),
});
export type StudioAuditEntry = z.infer<typeof StudioAuditEntrySchema>;

export type StudioStore = {
  principalByKeyHash(keyHash: string): Promise<StudioPrincipal | null>;
  listDocuments(limit: number): Promise<StudioDocument[]>;
  saveDocument(input: { actor: StudioPrincipal; requestId: string; document: StudioDocumentInput; checksum: string; now: Date }): Promise<StudioDocument | null>;
  listReleases(limit: number): Promise<StudioRelease[]>;
  createRelease(input: { actor: StudioPrincipal; requestId: string; release: CreateReleaseInput; id: string; now: Date }): Promise<StudioRelease | null>;
  approveRelease(input: { actor: StudioPrincipal; requestId: string; releaseId: string; id: string; now: Date }): Promise<StudioRelease | null>;
  publishRelease(input: { actor: StudioPrincipal; requestId: string; releaseId: string; now: Date }): Promise<StudioRelease | null>;
  listIntegrations(limit: number): Promise<StudioIntegration[]>;
  saveIntegration(input: { actor: StudioPrincipal; requestId: string; integration: StudioIntegrationInput; id: string; now: Date }): Promise<StudioIntegration | null>;
  listAudit(limit: number): Promise<StudioAuditEntry[]>;
};
