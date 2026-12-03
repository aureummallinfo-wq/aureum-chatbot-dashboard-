import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { GET as listDocumentsRoute, DELETE as deleteDocumentRoute } from "@/app/api/knowledge/documents/route";
import { GET as reviewDetailRoute } from "@/app/api/knowledge/documents/[documentId]/route";
import { POST as reviewActionRoute } from "@/app/api/knowledge/documents/[documentId]/review/route";
import { POST as uploadRoute } from "@/app/api/knowledge/upload/route";
import {
  ensureKnowledgeTablesOnce,
  getDocument,
  getReviewDocument,
  insertChunks,
  insertDocument,
  listDocuments,
  listReviewEvents,
  deleteDocument,
  transitionDocument,
} from "@/lib/knowledge/db";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/knowledge/db", () => ({
  ensureKnowledgeTablesOnce: vi.fn(),
  getDocument: vi.fn(),
  getReviewDocument: vi.fn(),
  insertChunks: vi.fn(),
  insertDocument: vi.fn(),
  markDocumentError: vi.fn(),
  listDocuments: vi.fn(),
  listReviewEvents: vi.fn(),
  deleteDocument: vi.fn(),
  transitionDocument: vi.fn(),
}));

const origin = "https://dashboard.example.com";
const documentId = "5c2de11a-211f-4edf-bf8a-c6af30b6f039";
const context = { params: Promise.resolve({ documentId }) };

function owner() {
  vi.mocked(getSession).mockResolvedValue({
    userId: "actor-id", workspaceId: "workspace-id", role: "owner",
  } as never);
}

function member() {
  vi.mocked(getSession).mockResolvedValue({
    userId: "member-id", workspaceId: "workspace-id", role: "member",
  } as never);
}

function actionRequest(body: unknown, requestOrigin = origin) {
  return new Request(`${origin}/api/knowledge/documents/${documentId}/review`, {
    method: "POST",
    headers: { origin: requestOrigin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  owner();
});

describe("knowledge publishing API", () => {
  it("lists workspace metadata to members without caching", async () => {
    member();
    vi.mocked(listDocuments).mockResolvedValue([{ id: documentId, review_status: "draft", review_note: "Private reviewer context", content: "" }] as never);
    const response = await listDocumentsRoute();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toMatchObject({ documents: [{ id: documentId, review_status: "draft", review_note: null }] });
    expect(listDocuments).toHaveBeenCalledWith("workspace-id");
  });

  it("shows review notes to workspace admins", async () => {
    vi.mocked(listDocuments).mockResolvedValue([{ id: documentId, review_note: "Needs revision", content: "" }] as never);
    const response = await listDocumentsRoute();
    expect((await response.json()).documents[0].review_note).toBe("Needs revision");
  });

  it("keeps extracted text and review history limited to admins", async () => {
    member();
    const denied = await reviewDetailRoute(new Request(`${origin}/api/knowledge/documents/${documentId}`), context);
    expect(denied.status).toBe(403);
    expect(getReviewDocument).not.toHaveBeenCalled();

    owner();
    vi.mocked(getReviewDocument).mockResolvedValue({ id: documentId, content: "Source text" } as never);
    vi.mocked(listReviewEvents).mockResolvedValue([{ id: "event-id", action: "submit" }] as never);
    const allowed = await reviewDetailRoute(new Request(`${origin}/api/knowledge/documents/${documentId}`), context);
    expect(allowed.headers.get("cache-control")).toContain("no-store");
    expect(await allowed.json()).toEqual({
      document: { id: documentId, content: "Source text" },
      events: [{ id: "event-id", action: "submit" }],
    });
    expect(getReviewDocument).toHaveBeenCalledWith(documentId, "workspace-id", "actor-id");
    expect(listReviewEvents).toHaveBeenCalledWith("workspace-id", documentId, "actor-id");
  });

  it("returns generic 404 when the review source is outside the workspace", async () => {
    vi.mocked(getReviewDocument).mockResolvedValue(null);
    const response = await reviewDetailRoute(new Request(`${origin}/api/knowledge/documents/${documentId}`), context);
    expect(response.status).toBe(404);
    expect(listReviewEvents).not.toHaveBeenCalled();
  });

  it("blocks member review and cross-origin mutations before database access", async () => {
    member();
    const memberResponse = await reviewActionRoute(actionRequest({ action: "submit" }), context);
    expect(memberResponse.status).toBe(403);
    owner();
    const originResponse = await reviewActionRoute(actionRequest({ action: "submit" }, "https://sibling.example.com"), context);
    expect(originResponse.status).toBe(403);
    expect(ensureKnowledgeTablesOnce).not.toHaveBeenCalled();
    expect(transitionDocument).not.toHaveBeenCalled();
  });

  it.each([
    [{ action: "reject" }, 400],
    [{ action: "reject", note: "a".repeat(501) }, 400],
    [{ action: "publish" }, 400],
    [{ action: "publish", expiresAt: new Date(Date.now() - 60_000).toISOString() }, 400],
    [{ action: "publish", expiresAt: new Date(Date.now() + 366 * 86400_000).toISOString() }, 400],
    [{ action: "submit", expiresAt: new Date().toISOString() }, 400],
    [{ action: "arbitrary" }, 400],
  ])("rejects invalid review input %o", async (body, status) => {
    const response = await reviewActionRoute(actionRequest(body), context);
    expect(response.status).toBe(status);
    expect(transitionDocument).not.toHaveBeenCalled();
  });

  it("rejects malformed document IDs before querying review state", async () => {
    const response = await reviewActionRoute(actionRequest({ action: "submit" }), {
      params: Promise.resolve({ documentId: "not-a-uuid" }),
    });
    expect(response.status).toBe(404);
    expect(transitionDocument).not.toHaveBeenCalled();
  });

  it("passes a bounded publication expiry to the atomic transition", async () => {
    const expiresAt = new Date(Date.now() + 7 * 86400_000).toISOString();
    vi.mocked(transitionDocument).mockResolvedValue({
      ok: true, document: { id: documentId, review_status: "published", expires_at: expiresAt },
    } as never);
    const response = await reviewActionRoute(actionRequest({ action: "publish", expiresAt }), context);
    expect(response.status).toBe(200);
    expect(transitionDocument).toHaveBeenCalledWith({
      workspaceId: "workspace-id", documentId, actorUserId: "actor-id",
      action: "publish", note: undefined, expiresAt,
    });
  });

  it("normalizes a valid offset expiry to UTC for the database transition", async () => {
    const utcExpiry = new Date(Date.now() + 7 * 86400_000).toISOString();
    const offsetExpiry = utcExpiry.replace("Z", "+00:00");
    vi.mocked(transitionDocument).mockResolvedValue({
      ok: true, document: { id: documentId, review_status: "published" },
    } as never);
    const response = await reviewActionRoute(actionRequest({ action: "publish", expiresAt: offsetExpiry }), context);
    expect(response.status).toBe(200);
    expect(transitionDocument).toHaveBeenCalledWith(expect.objectContaining({ expiresAt: utcExpiry }));
  });

  it("submits a draft with a scoped actor and returns a conflict for a stale transition", async () => {
    vi.mocked(transitionDocument).mockResolvedValueOnce({
      ok: true, document: { id: documentId, review_status: "in_review" },
    } as never);
    const response = await reviewActionRoute(actionRequest({ action: "submit", note: "Check rates" }), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ document: { id: documentId, review_status: "in_review" } });
    expect(transitionDocument).toHaveBeenCalledWith({
      workspaceId: "workspace-id", documentId, actorUserId: "actor-id",
      action: "submit", note: "Check rates", expiresAt: undefined,
    });

    vi.mocked(transitionDocument).mockResolvedValueOnce({ ok: false, code: "conflict" } as never);
    const stale = await reviewActionRoute(actionRequest({ action: "submit" }), context);
    expect(stale.status).toBe(409);
  });

  it("preserves reviewed documents and distinguishes missing IDs within the workspace", async () => {
    vi.mocked(deleteDocument).mockResolvedValue(false);
    vi.mocked(getDocument).mockResolvedValueOnce({ id: documentId } as never).mockResolvedValueOnce(null);
    const request = () => new Request(`${origin}/api/knowledge/documents`, {
      method: "DELETE",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ documentId }),
    });
    const locked = await deleteDocumentRoute(request());
    const missing = await deleteDocumentRoute(request());
    expect(locked.status).toBe(409);
    expect(missing.status).toBe(404);
    expect(getDocument).toHaveBeenCalledWith(documentId, "workspace-id");
  });

  it("records uploader provenance and reports a ready draft after processing", async () => {
    vi.mocked(insertDocument).mockResolvedValue(documentId);
    const form = new FormData();
    form.set("file", new File(["# Product policy\nWarranty is twelve months."], "policy.md", { type: "text/markdown" }));
    const response = await uploadRoute(new Request(`${origin}/api/knowledge/upload`, {
      method: "POST", headers: { origin }, body: form,
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: documentId, status: "ready", reviewStatus: "draft" });
    expect(insertDocument).toHaveBeenCalledWith(
      "workspace-id", expect.any(String), expect.any(String), "policy.md", "md", expect.any(String), "actor-id",
    );
    expect(insertChunks).toHaveBeenCalled();
  });
});
