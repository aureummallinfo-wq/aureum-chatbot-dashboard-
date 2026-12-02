import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { ensureKnowledgeTablesOnce, listDocuments, deleteDocument } from "@/lib/knowledge/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  await ensureKnowledgeTablesOnce();
  const documents = await listDocuments(session.workspaceId);
  return NextResponse.json({ documents });
}

export async function DELETE(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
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
  const deleted = await deleteDocument(body.documentId, session.workspaceId);

  if (!deleted) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true });
}
