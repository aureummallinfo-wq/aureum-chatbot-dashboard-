import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { sameDashboardOrigin } from "@/lib/auth/origin";
import { ensureKnowledgeTablesOnce, listDocuments, deleteDocument } from "@/lib/knowledge/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  await ensureKnowledgeTablesOnce();
  const documents = await listDocuments(session.workspaceId);
  return NextResponse.json({ documents });
}

export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }
  if (session.role !== "owner" && session.role !== "admin") {
    return NextResponse.json({ error: "Workspace admin access is required." }, { status: 403 });
  }
  if (!sameDashboardOrigin(request)) {
    return NextResponse.json({ error: "This request origin is not allowed." }, { status: 403 });
  }

  let body: { documentId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (!body.documentId) {
    return NextResponse.json({ error: "documentId is required." }, { status: 400 });
  }

  await ensureKnowledgeTablesOnce();
  const deleted = await deleteDocument(body.documentId, session.workspaceId, session.userId);

  if (!deleted) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true });
}
