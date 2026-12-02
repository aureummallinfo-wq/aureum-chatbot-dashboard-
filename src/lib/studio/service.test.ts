import { describe, expect, it, vi } from "vitest";
import type { StudioPrincipal, StudioStore } from "@/lib/studio/contracts";
import {
  canonicalJson,
  contentChecksum,
  createStudioService,
  integrationSettingsAreNonSecret,
  StudioConflictError,
  StudioValidationError,
} from "@/lib/studio/service";

const editor: StudioPrincipal = {
  id: "11111111-1111-4111-8111-111111111111", email: "editor@example.com",
  displayName: "Content Editor", role: "content_editor", status: "active",
};
const approver: StudioPrincipal = {
  id: "22222222-2222-4222-8222-222222222222", email: "approver@example.com",
  displayName: "Release Approver", role: "release_approver", status: "active",
};
const integrationManager: StudioPrincipal = {
  id: "33333333-3333-4333-8333-333333333333", email: "integrations@example.com",
  displayName: "Integration Manager", role: "integration_manager", status: "active",
};

function mockStore(overrides: Partial<StudioStore> = {}): StudioStore {
  return {
    principalByKeyHash: vi.fn(async () => null), listDocuments: vi.fn(async () => []),
    saveDocument: vi.fn(async () => null), listReleases: vi.fn(async () => []),
    createRelease: vi.fn(async () => null), approveRelease: vi.fn(async () => null),
    publishRelease: vi.fn(async () => null), listIntegrations: vi.fn(async () => []),
    saveIntegration: vi.fn(async () => null), listAudit: vi.fn(async () => []), ...overrides,
  };
}

describe("AI Studio governance service", () => {
  it("produces a stable checksum independent of object key order", () => {
    expect(canonicalJson({ z: 1, nested: { b: 2, a: 1 } })).toBe('{"nested":{"a":1,"b":2},"z":1}');
    expect(contentChecksum({ a: 1, b: [2, 3] })).toBe(contentChecksum({ b: [2, 3], a: 1 }));
  });

  it("allows editors to create releases but reserves approval for approvers", async () => {
    const release = {
      id: "44444444-4444-4444-8444-444444444444", documentId: "55555555-5555-4555-8555-555555555555",
      revision: 1, version: "kb.1", checksum: "a".repeat(64), status: "pending_approval" as const,
      createdBy: editor.id, approvedBy: null, publishedBy: null, createdAt: "2026-11-30T00:00:00.000Z",
      approvedAt: null, publishedAt: null,
    };
    const store = mockStore({ createRelease: vi.fn(async () => release), approveRelease: vi.fn(async () => ({
      ...release, status: "approved" as const, approvedBy: approver.id, approvedAt: "2026-11-30T00:01:00.000Z",
    })) });
    const service = createStudioService({ store, id: () => "66666666-6666-4666-8666-666666666666" });
    await expect(service.createRelease(editor, { documentId: release.documentId, revision: 1, version: "kb.1" })).resolves.toEqual(release);
    await expect(service.approveRelease(editor, release.id)).rejects.toBeInstanceOf(StudioValidationError);
    await expect(service.approveRelease(approver, release.id)).resolves.toMatchObject({ status: "approved", approvedBy: approver.id });
  });

  it("rejects secret-like integration settings before storage", async () => {
    const saveIntegration = vi.fn();
    const service = createStudioService({ store: mockStore({ saveIntegration }) });
    const input = {
      key: "crm_sync", displayName: "CRM Sync", kind: "crm", status: "configured",
      endpointOrigin: "https://crm.example.com", secretRef: "CRM_SYNC_SECRET", expectedRevision: 0,
      settings: { retries: 3, nested: { apiToken: "must-not-be-stored" } },
    };
    expect(integrationSettingsAreNonSecret(input.settings)).toBe(false);
    await expect(service.saveIntegration(integrationManager, input)).rejects.toBeInstanceOf(StudioValidationError);
    expect(saveIntegration).not.toHaveBeenCalled();
  });

  it("surfaces optimistic revision conflicts without overwriting", async () => {
    const service = createStudioService({ store: mockStore({ saveDocument: vi.fn(async () => null) }) });
    await expect(service.saveDocument(editor, {
      kind: "knowledge_base", slug: "approved-facts", title: "Approved facts", expectedRevision: 2,
      content: { version: 2 },
    })).rejects.toBeInstanceOf(StudioConflictError);
  });
});
