import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { ensureKnowledgeTablesOnce, getReviewDocument, listReviewEvents } from "@/lib/knowledge/db";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ documentId: string }> };
const DOCUMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(_request: Request, { params }: Context) {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return respond({ error: "Not authenticated." }, 401);
  }
  if (session.role !== "owner" && session.role !== "admin") {
    return respond({ error: "Workspace admin access is required." }, 403);
  }

  const { documentId } = await params;
  if (!DOCUMENT_ID.test(documentId)) return respond({ error: "Document not found." }, 404);

  await ensureKnowledgeTablesOnce();
  const document = await getReviewDocument(documentId, session.workspaceId, session.userId);
  if (!document) return respond({ error: "Document not found." }, 404);

  const events = await listReviewEvents(session.workspaceId, documentId, session.userId);
  return respond({ document, events });
}
