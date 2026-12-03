import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { sameDashboardOrigin } from "@/lib/auth/origin";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { ensureKnowledgeTablesOnce, listDocuments, deleteDocument, getDocument } from "@/lib/knowledge/db";

export const dynamic = "force-dynamic";

const DOCUMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return respond({ error: "Not authenticated." }, 401);
  }

  await ensureKnowledgeTablesOnce();
  const documents = (await listDocuments(session.workspaceId)).map((document) =>
    session.role === "owner" || session.role === "admin"
      ? document
      : { ...document, review_note: null },
  );
  return respond({ documents });
}

export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return respond({ error: "Not authenticated." }, 401);
  }
  if (session.role !== "owner" && session.role !== "admin") {
    return respond({ error: "Workspace admin access is required." }, 403);
  }
  if (!sameDashboardOrigin(request)) {
    return respond({ error: "This request origin is not allowed." }, 403);
  }

  let body: unknown;
  try {
    body = await readJsonRequest(request, { maxBytes: 1024 });
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return respond({ error: error.message }, error.status);
    return respond({ error: "Invalid JSON." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).length !== 1 || !("documentId" in body)
    || typeof body.documentId !== "string" || !DOCUMENT_ID.test(body.documentId)) {
    return respond({ error: "Valid documentId is required." }, 400);
  }

  await ensureKnowledgeTablesOnce();
  const deleted = await deleteDocument(body.documentId, session.workspaceId, session.userId);
  if (deleted) return respond({ deleted: true });

  // A reviewed document is retained for audit. The workspace scope keeps
  // cross-workspace and unknown IDs indistinguishable.
  const existing = await getDocument(body.documentId, session.workspaceId);
  if (existing) return respond({ error: "Reviewed or locked documents cannot be deleted." }, 409);
  return respond({ error: "Document not found." }, 404);
}
