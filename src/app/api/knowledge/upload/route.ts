import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { sameDashboardOrigin } from "@/lib/auth/origin";
import { ensureKnowledgeTablesOnce, insertDocument, insertChunks, markDocumentError } from "@/lib/knowledge/db";
import { chunkText, extractTitle, extractCategory } from "@/lib/knowledge/chunker";

export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_EXTENSIONS = new Set([".txt", ".md", ".pdf", ".docx"]);

function errorResponse(status: number, message: string) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId || !session.userId) {
    return errorResponse(401, "Not authenticated or no workspace.");
  }
  if (session.role !== "owner" && session.role !== "admin") {
    return errorResponse(403, "Workspace admin access is required.");
  }
  if (!sameDashboardOrigin(request)) {
    return errorResponse(403, "This request origin is not allowed.");
  }

  await ensureKnowledgeTablesOnce();

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse(400, "Invalid form data.");
  }

  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return errorResponse(400, "No file provided. Send a 'file' field.");
  }

  if (!file.name.trim() || file.name.length > 255 || /[\x00-\x1f]/.test(file.name)) {
    return errorResponse(400, "File name must be 1–255 printable characters.");
  }

  const ext = "." + file.name.split(".").pop()?.toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return errorResponse(400, `Unsupported file type. Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}`);
  }

  if (file.size > MAX_FILE_SIZE) {
    return errorResponse(400, "File too large. Maximum 5MB.");
  }

  let textContent: string;

  if (ext === ".md" || ext === ".txt") {
    textContent = await file.text();
  } else if (ext === ".pdf") {
    // For PDF: extract raw text (basic approach)
    const buffer = await file.arrayBuffer();
    textContent = extractTextFromPdf(new Uint8Array(buffer));
  } else if (ext === ".docx") {
    const buffer = await file.arrayBuffer();
    textContent = extractTextFromDocx(new Uint8Array(buffer));
  } else {
    return errorResponse(400, "Unsupported file type.");
  }

  if (!textContent.trim()) {
    return errorResponse(400, "File appears to be empty or could not be read.");
  }

  const suppliedTitle = formData.get("title");
  const suppliedCategory = formData.get("category");
  if ((suppliedTitle !== null && typeof suppliedTitle !== "string")
    || (suppliedCategory !== null && typeof suppliedCategory !== "string")) {
    return errorResponse(400, "Title and category must be text.");
  }
  if ((typeof suppliedTitle === "string" && suppliedTitle.length > 200)
    || (typeof suppliedCategory === "string" && suppliedCategory.length > 100)) {
    return errorResponse(400, "Title or category is too long.");
  }
  const title = (typeof suppliedTitle === "string" && suppliedTitle.trim()
    ? suppliedTitle.trim()
    : extractTitle(textContent, file.name).trim().slice(0, 200));
  const category = (typeof suppliedCategory === "string" && suppliedCategory.trim()
    ? suppliedCategory.trim()
    : extractCategory(textContent).trim().slice(0, 100));
  if (!title || !category) {
    return errorResponse(400, "Title and category are required.");
  }

  try {
    const documentId = await insertDocument(
      session.workspaceId,
      title,
      category,
      file.name,
      ext.slice(1),
      textContent,
      session.userId,
    );

    // Chunk and store
    try {
      const chunks = chunkText(textContent);
      await insertChunks(documentId, session.workspaceId, session.userId, chunks);

      return NextResponse.json({
        id: documentId,
        title,
        category,
        fileName: file.name,
        chunkCount: chunks.length,
        status: "ready",
        reviewStatus: "draft",
      }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      await markDocumentError(documentId);
      return errorResponse(500, "Failed to process document chunks.");
    }
  } catch {
    return errorResponse(500, "Failed to store document.");
  }
}

function extractTextFromPdf(bytes: Uint8Array): string {
  // Basic PDF text extraction — handles most text-based PDFs
  // For production, use a proper PDF library
  const text = new TextDecoder("latin1").decode(bytes);
  const textBlocks: string[] = [];

  // Extract text between BT and ET markers
  const streamRegex = /stream\s*([\s\S]*?)endstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(text)) !== null) {
    const stream = match[1];
    const tjRegex = /\(([^)]*)\)\s*Tj|<([0-9A-Fa-f]+)>\s*Tj|\[([^\]]*)\]\s*TJ/g;
    let tjMatch: RegExpExecArray | null;
    while ((tjMatch = tjRegex.exec(stream)) !== null) {
      if (tjMatch[1]) {
        textBlocks.push(decodePdfString(tjMatch[1]));
      } else if (tjMatch[3]) {
        const parts = tjMatch[3].match(/\(([^)]*)\)/g);
        if (parts) {
          textBlocks.push(parts.map((p) => decodePdfString(p.slice(1, -1))).join(""));
        }
      }
    }
  }

  return textBlocks.join(" ").replace(/\s+/g, " ").trim();
}

function decodePdfString(s: string): string {
  return s
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\\/g, "\\")
    .replace(/\\([()])/g, "$1");
}

function extractTextFromDocx(bytes: Uint8Array): string {
  // Basic DOCX text extraction — DOCX is a ZIP with XML inside
  // Look for text content in the raw bytes
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);

  // Extract text between <w:t> tags
  const textParts: string[] = [];
  const regex = /<w:t[^>]*>([^<]*)<\/w:t>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) textParts.push(match[1]);
  }

  if (textParts.length > 0) {
    return textParts.join(" ").replace(/\s+/g, " ").trim();
  }

  // Fallback: strip all XML tags
  return text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 50000);
}
