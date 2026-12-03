import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { sameDashboardOrigin } from "@/lib/auth/origin";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { ensureKnowledgeTablesOnce, transitionDocument } from "@/lib/knowledge/db";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ documentId: string }> };
const DOCUMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "private, no-store" };
const Note = z.string().trim().min(1).max(500);
const ReviewSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("submit"), note: Note.optional() }).strict(),
  z.object({ action: z.literal("publish"), note: Note.optional(), expiresAt: z.iso.datetime({ offset: true }) }).strict(),
  z.object({ action: z.literal("reject"), note: Note }).strict(),
  z.object({ action: z.literal("withdraw"), note: Note.optional() }).strict(),
]);

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: Request, { params }: Context) {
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

  const { documentId } = await params;
  if (!DOCUMENT_ID.test(documentId)) return respond({ error: "Document not found." }, 404);

  let input: z.infer<typeof ReviewSchema>;
  try {
    input = ReviewSchema.parse(await readJsonRequest(request, { maxBytes: 2048 }));
  } catch (error) {
    if (error instanceof HttpRequestGuardError) return respond({ error: error.message }, error.status);
    return respond({ error: "Invalid review action, note, or expiry." }, 400);
  }

  if (input.action === "publish") {
    const expiry = Date.parse(input.expiresAt);
    const maxExpiry = Date.now() + 365 * 24 * 60 * 60 * 1000;
    if (!Number.isFinite(expiry) || expiry <= Date.now() || expiry > maxExpiry) {
      return respond({ error: "Publish expiry must be in the next 365 days." }, 400);
    }
  }

  await ensureKnowledgeTablesOnce();
  const result = await transitionDocument({
    workspaceId: session.workspaceId,
    documentId,
    actorUserId: session.userId,
    action: input.action,
    note: input.note,
    expiresAt: input.action === "publish" ? new Date(input.expiresAt).toISOString() : undefined,
  });

  if (result.ok) return respond({ document: result.document });
  if (result.code === "not_found") return respond({ error: "Document not found." }, 404);
  if (result.code === "forbidden") return respond({ error: "Another active workspace owner or admin must review this document." }, 403);
  if (result.code === "conflict") return respond({ error: "Document state changed. Refresh and try again." }, 409);
  return respond({ error: "Invalid review action, note, or expiry." }, 400);
}
