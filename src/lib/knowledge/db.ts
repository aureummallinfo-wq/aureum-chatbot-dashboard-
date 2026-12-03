import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";

export type KnowledgeReviewStatus = "draft" | "in_review" | "published" | "rejected" | "withdrawn";
export type KnowledgeReviewAction = "submit" | "publish" | "reject" | "withdraw";

export type KnowledgeDocument = {
  id: string;
  workspace_id: string;
  title: string;
  category: string;
  file_name: string;
  file_type: string;
  content: string;
  chunk_count: number;
  status: "processing" | "ready" | "error";
  review_status: KnowledgeReviewStatus;
  is_live: boolean;
  uploaded_by: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  published_at: string | null;
  expires_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
};

export type KnowledgeReviewEvent = {
  id: string;
  workspace_id: string;
  document_id: string;
  actor_user_id: string;
  actor_name: string;
  action: KnowledgeReviewAction;
  note: string | null;
  created_at: string;
};

export type KnowledgeChunk = {
  id: string;
  document_id: string;
  workspace_id: string;
  chunk_index: number;
  content: string;
  token_count: number;
  created_at: string;
};

let tablesReady: Promise<void> | null = null;

export function ensureKnowledgeTablesOnce(): Promise<void> {
  if (!tablesReady) tablesReady = ensureKnowledgeTables().catch((e) => { tablesReady = null; throw e; });
  return tablesReady;
}

async function ensureKnowledgeTables() {
  // Migrations 0008 and 0013 own this schema. The runtime has no DDL grants.
}

const DOCUMENT_COLUMNS = [
  "id", "workspace_id", "title", "category", "file_name", "file_type",
  "content", "chunk_count", "status", "review_status", "uploaded_by",
  "submitted_by", "submitted_at", "reviewed_by", "reviewed_at",
  "published_at", "expires_at", "review_note", "created_at", "updated_at",
].join(", ");
const LIVE_EXPRESSION = "(status = 'ready' AND review_status = 'published' AND expires_at > clock_timestamp()) AS is_live";

export async function insertDocument(
  workspaceId: string,
  title: string,
  category: string,
  fileName: string,
  fileType: string,
  content: string,
  actorUserId: string,
): Promise<string> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    [
      "INSERT INTO chatbot_knowledge_documents",
      "(workspace_id, title, category, file_name, file_type, content, status, uploaded_by)",
      "SELECT $1, $2, $3, $4, $5, $6, 'processing', $7",
      "WHERE EXISTS (SELECT 1 FROM chatbot_workspace_members",
      " WHERE workspace_id = $1 AND user_id = $7 AND role IN ('owner', 'admin'))",
      "RETURNING id",
    ].join("\n"),
    [workspaceId, title, category, fileName, fileType, content, actorUserId],
  )) as Array<{ id: string }>;
  if (!rows[0]) throw new Error("Knowledge upload requires an active workspace manager.");
  return rows[0].id;
}

const MAX_BATCH_CHUNKS = 96;
const MAX_BATCH_BYTES = 192 * 1024;

export async function insertChunks(
  documentId: string,
  workspaceId: string,
  actorId: string,
  chunks: Array<{ content: string; tokenCount: number }>,
): Promise<void> {
  const db = getSqlExecutor();
  type Row = { chunk_index: number; content: string; token_count: number };
  let batch: Row[] = [];
  let batchBytes = 2; // JSON array brackets

  const flush = async () => {
    if (batch.length === 0) return;
    const payload = JSON.stringify(batch);
    if (Buffer.byteLength(payload, "utf8") > MAX_BATCH_BYTES) throw new Error("Knowledge batch exceeds the payload limit.");
    const rows = (await db.query(
      [
        "WITH source AS (",
        "SELECT d.id, d.workspace_id FROM chatbot_knowledge_documents d",
        "WHERE d.id = $1 AND d.workspace_id = $2 AND d.status = 'processing'",
        "AND d.review_status = 'draft'",
        "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor",
        " WHERE actor.workspace_id = d.workspace_id AND actor.user_id = $3",
        " AND actor.role IN ('owner', 'admin'))",
        "FOR SHARE OF d",
        "), inserted AS (",
        "INSERT INTO chatbot_knowledge_chunks",
        "(document_id, workspace_id, chunk_index, content, token_count)",
        "SELECT source.id, source.workspace_id, item.chunk_index, item.content, item.token_count",
        "FROM source CROSS JOIN jsonb_to_recordset($4::jsonb)",
        " AS item(chunk_index integer, content text, token_count integer)",
        "RETURNING id",
        ") SELECT count(*)::int AS inserted_count FROM inserted",
      ].join("\n"),
      [documentId, workspaceId, actorId, payload],
    )) as Array<{ inserted_count: number | string }>;
    if (Number(rows[0]?.inserted_count) !== batch.length) {
      throw new Error("Knowledge chunks could not be stored for this workspace.");
    }
    batch = [];
    batchBytes = 2;
  };

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    if (!chunk.content.trim() || chunk.content.length > 1500
      || !Number.isInteger(chunk.tokenCount) || chunk.tokenCount < 0) {
      throw new Error("Knowledge chunk is invalid or exceeds the size limit.");
    }
    const row: Row = { chunk_index: i, content: chunk.content, token_count: chunk.tokenCount };
    const rowBytes = Buffer.byteLength(JSON.stringify(row), "utf8");
    if (rowBytes + 2 > MAX_BATCH_BYTES) throw new Error("Knowledge chunk exceeds the payload limit.");
    if (batch.length >= MAX_BATCH_CHUNKS
      || batchBytes + rowBytes + (batch.length === 0 ? 0 : 1) > MAX_BATCH_BYTES) {
      await flush();
    }
    batchBytes += rowBytes + (batch.length === 0 ? 0 : 1);
    batch.push(row);
  }
  await flush();

  const ready = await db.query(
    [
      "WITH changed AS (",
      "UPDATE chatbot_knowledge_documents SET chunk_count = $1, status = 'ready', updated_at = now()",
      "WHERE id = $2 AND workspace_id = $3 AND status = 'processing' AND review_status = 'draft'",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = $3",
      " AND actor.user_id = $4 AND actor.role IN ('owner', 'admin'))",
      "RETURNING id, workspace_id",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id)",
      "SELECT changed.workspace_id, $4, 'knowledge.document.ready', 'knowledge_document', changed.id",
      "FROM changed RETURNING id",
      ")",
      "SELECT changed.id FROM changed JOIN logged ON true",
    ].join("\n"),
    [chunks.length, documentId, workspaceId, actorId],
  );
  if (!ready[0]) throw new Error("Document could not be marked ready.");
}

export async function markDocumentError(documentId: string): Promise<void> {
  const db = getSqlExecutor();
  await db.query(
    "UPDATE chatbot_knowledge_documents SET status = 'error', updated_at = now() WHERE id = $1 AND status = 'processing' AND review_status = 'draft'",
    [documentId],
  );
}

export async function listDocuments(workspaceId: string): Promise<KnowledgeDocument[]> {
  const db = getSqlExecutor();
  return (await db.query(
    [
      "SELECT id, workspace_id, title, category, file_name, file_type,",
      "'' AS content, chunk_count, status, review_status, uploaded_by,",
      "submitted_by, submitted_at, reviewed_by, reviewed_at, published_at,",
      "expires_at, review_note, created_at, updated_at,",
      LIVE_EXPRESSION,
      "FROM chatbot_knowledge_documents",
      "WHERE workspace_id = $1",
      "ORDER BY created_at DESC",
    ].join("\n"),
    [workspaceId],
  )) as KnowledgeDocument[];
}

export async function getDocument(documentId: string, workspaceId: string): Promise<KnowledgeDocument | null> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT " + DOCUMENT_COLUMNS + ", " + LIVE_EXPRESSION + " FROM chatbot_knowledge_documents WHERE id = $1 AND workspace_id = $2 LIMIT 1",
    [documentId, workspaceId],
  )) as KnowledgeDocument[];
  return rows[0] ?? null;
}

export async function getReviewDocument(
  documentId: string,
  workspaceId: string,
  actorUserId: string,
): Promise<KnowledgeDocument | null> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    [
      "SELECT " + DOCUMENT_COLUMNS + ", " + LIVE_EXPRESSION + " FROM chatbot_knowledge_documents d",
      "WHERE d.id = $1 AND d.workspace_id = $2",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor",
      " WHERE actor.workspace_id = d.workspace_id AND actor.user_id = $3",
      " AND actor.role IN ('owner', 'admin'))",
      "LIMIT 1",
    ].join("\n"),
    [documentId, workspaceId, actorUserId],
  )) as KnowledgeDocument[];
  return rows[0] ?? null;
}

export async function listReviewEvents(
  workspaceId: string,
  documentId: string,
  actorUserId: string,
): Promise<KnowledgeReviewEvent[]> {
  const db = getSqlExecutor();
  return (await db.query(
    [
      "SELECT e.id, e.workspace_id, e.document_id, e.actor_user_id, u.name AS actor_name,",
      "e.action, e.note, e.created_at",
      "FROM chatbot_knowledge_review_events e",
      "JOIN chatbot_users u ON u.id = e.actor_user_id",
      "WHERE e.workspace_id = $1 AND e.document_id = $2",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor",
      " WHERE actor.workspace_id = e.workspace_id AND actor.user_id = $3",
      " AND actor.role IN ('owner', 'admin'))",
      "ORDER BY e.created_at DESC, e.id DESC LIMIT 100",
    ].join("\n"),
    [workspaceId, documentId, actorUserId],
  )) as KnowledgeReviewEvent[];
}

export type KnowledgeTransitionInput = {
  workspaceId: string;
  documentId: string;
  actorUserId: string;
  action: KnowledgeReviewAction;
  note?: string;
  expiresAt?: string;
};

export type KnowledgeTransitionResult =
  | { ok: true; document: KnowledgeDocument }
  | { ok: false; code: "not_found" | "forbidden" | "conflict" | "invalid" };

export async function transitionDocument(input: KnowledgeTransitionInput): Promise<KnowledgeTransitionResult> {
  const { workspaceId, documentId, actorUserId, action } = input;
  if (!["submit", "publish", "reject", "withdraw"].includes(action)) return { ok: false, code: "invalid" };
  const note = input.note?.trim() || null;
  if (note && note.length > 500) return { ok: false, code: "invalid" };
  if (action === "reject" && !note) return { ok: false, code: "invalid" };

  let expiry: string | null = null;
  if (action === "publish") {
    if (typeof input.expiresAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(input.expiresAt)) {
      return { ok: false, code: "invalid" };
    }
    const timestamp = Date.parse(input.expiresAt);
    if (!Number.isFinite(timestamp) || timestamp <= Date.now() || timestamp > Date.now() + 365 * 24 * 60 * 60 * 1000) {
      return { ok: false, code: "invalid" };
    }
    expiry = input.expiresAt;
  } else if (input.expiresAt !== undefined) {
    return { ok: false, code: "invalid" };
  }

  const db = getSqlExecutor();
  // One SQL statement keeps document state, immutable review event, and
  // workspace Activity in one transaction. The old state predicate closes
  // concurrent review races; a second reviewer receives a conflict.
  const rows = (await db.query(
    [
      "WITH changed AS (",
      " UPDATE chatbot_knowledge_documents d SET",
      " review_status = CASE $4::text",
      "   WHEN 'submit' THEN 'in_review' WHEN 'publish' THEN 'published'",
      "   WHEN 'reject' THEN 'rejected' ELSE 'withdrawn' END,",
      " submitted_by = CASE WHEN $4 = 'submit' THEN $3::uuid ELSE d.submitted_by END,",
      " submitted_at = CASE WHEN $4 = 'submit' THEN clock_timestamp() ELSE d.submitted_at END,",
      " reviewed_by = CASE WHEN $4 IN ('publish', 'reject') THEN $3::uuid",
      "   WHEN $4 = 'submit' THEN NULL ELSE d.reviewed_by END,",
      " reviewed_at = CASE WHEN $4 IN ('publish', 'reject') THEN clock_timestamp()",
      "   WHEN $4 = 'submit' THEN NULL ELSE d.reviewed_at END,",
      " published_at = CASE WHEN $4 = 'publish' THEN clock_timestamp()",
      "   WHEN $4 = 'submit' THEN NULL ELSE d.published_at END,",
      " expires_at = CASE WHEN $4 = 'publish' THEN $6::timestamptz",
      "   WHEN $4 = 'submit' THEN NULL ELSE d.expires_at END,",
      " review_note = CASE WHEN $4 = 'reject' THEN $5::text",
      "   WHEN $4 = 'submit' THEN NULL ELSE d.review_note END,",
      " updated_at = clock_timestamp()",
      " WHERE d.id = $2::uuid AND d.workspace_id = $1::uuid AND d.status = 'ready'",
      " AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor",
      "   WHERE actor.workspace_id = $1::uuid AND actor.user_id = $3::uuid",
      "   AND actor.role IN ('owner', 'admin'))",
      " AND (",
      "   ($4 = 'submit' AND (d.review_status IN ('draft', 'rejected', 'withdrawn')",
      "      OR (d.review_status = 'published' AND d.expires_at <= clock_timestamp())))",
      "   OR ($4 IN ('publish', 'reject') AND d.review_status = 'in_review'",
      "      AND d.submitted_by IS NOT NULL AND d.submitted_by <> $3::uuid",
      "      AND (d.uploaded_by IS NULL OR d.uploaded_by <> $3::uuid)",
      "      AND ($4 <> 'publish' OR ($6::timestamptz > clock_timestamp()",
      "        AND $6::timestamptz <= clock_timestamp() + interval '365 days'))",
      "      AND ($4 <> 'reject' OR (char_length($5::text) BETWEEN 1 AND 500)))",
      "   OR ($4 = 'withdraw' AND d.review_status = 'published')",
      " )",
      " RETURNING d.*",
      "), reviewed AS (",
      " INSERT INTO chatbot_knowledge_review_events",
      " (workspace_id, document_id, actor_user_id, action, note)",
      " SELECT changed.workspace_id, changed.id, $3::uuid, $4::text, $5::text FROM changed",
      " RETURNING id, workspace_id, document_id",
      "), logged AS (",
      " INSERT INTO chatbot_workspace_activity",
      " (workspace_id, actor_user_id, action, resource_type, resource_id)",
      " SELECT reviewed.workspace_id, $3::uuid,",
      " CASE $4::text WHEN 'submit' THEN 'knowledge.document.submitted'",
      " WHEN 'publish' THEN 'knowledge.document.published'",
      " WHEN 'reject' THEN 'knowledge.document.rejected'",
      " ELSE 'knowledge.document.withdrawn' END, 'knowledge_document', reviewed.document_id",
      " FROM reviewed RETURNING id",
      ")",
      "SELECT changed.*, (changed.status = 'ready' AND changed.review_status = 'published' AND changed.expires_at > clock_timestamp()) AS is_live",
      "FROM changed JOIN reviewed ON reviewed.document_id = changed.id",
      "JOIN logged ON true",
    ].join("\n"),
    [workspaceId, documentId, actorUserId, action, note, expiry],
  )) as KnowledgeDocument[];

  if (rows[0]) return { ok: true, document: rows[0] };
  const reason = (await db.query(
    [
      "SELECT d.id, EXISTS (SELECT 1 FROM chatbot_workspace_members actor",
      "WHERE actor.workspace_id = d.workspace_id AND actor.user_id = $3",
      "AND actor.role IN ('owner', 'admin')) AS can_manage",
      "FROM chatbot_knowledge_documents d WHERE d.id = $2 AND d.workspace_id = $1 LIMIT 1",
    ].join("\n"),
    [workspaceId, documentId, actorUserId],
  )) as Array<{ id: string; can_manage: boolean }>;
  if (!reason[0]) return { ok: false, code: "not_found" };
  return { ok: false, code: reason[0].can_manage ? "conflict" : "forbidden" };
}

export async function deleteDocument(documentId: string, workspaceId: string, actorId: string): Promise<boolean> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    [
      "WITH changed AS (",
      "DELETE FROM chatbot_knowledge_documents WHERE id = $1 AND workspace_id = $2",
      "AND review_status = 'draft' AND NOT EXISTS",
      " (SELECT 1 FROM chatbot_knowledge_review_events e WHERE e.document_id = $1 AND e.workspace_id = $2)",
      "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = $2",
      " AND actor.user_id = $3 AND actor.role IN ('owner', 'admin'))",
      "RETURNING id, workspace_id",
      "), logged AS (",
      "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id)",
      "SELECT changed.workspace_id, $3, 'knowledge.document.deleted', 'knowledge_document', changed.id",
      "FROM changed RETURNING id",
      ")",
      "SELECT changed.id FROM changed JOIN logged ON true",
    ].join("\n"),
    [documentId, workspaceId, actorId],
  )) as Array<{ id: string }>;
  return rows.length > 0;
}

export async function searchChunks(workspaceId: string, query: string, limit = 5): Promise<KnowledgeChunk[]> {
  const db = getSqlExecutor();
  // Unicode literal words in every supported script. Punctuation must not
  // become a SQL LIKE wildcard or an unsupported claim can gain evidence.
  const searchTerms = (query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((term) => Array.from(term).length > 2)
    .slice(0, 10);
  if (searchTerms.length === 0) return [];

  const likeConditions = searchTerms.map((_, i) => "LOWER(c.content) LIKE $" + (i + 2)).join(" OR ");
  const params: unknown[] = [workspaceId, ...searchTerms.map((t) => "%" + t + "%"), Math.max(1, Math.min(20, limit))];
  return (await db.query(
    [
      "SELECT c.id, c.document_id, c.workspace_id, c.chunk_index, c.content, c.token_count, c.created_at",
      "FROM chatbot_knowledge_chunks c",
      "JOIN chatbot_knowledge_documents d ON d.id = c.document_id AND d.workspace_id = $1",
      "WHERE c.workspace_id = $1 AND d.status = 'ready' AND d.review_status = 'published'",
      "AND d.expires_at > clock_timestamp() AND (" + likeConditions + ")",
      "ORDER BY c.token_count ASC",
      "LIMIT $" + params.length,
    ].join("\n"),
    params,
  )) as KnowledgeChunk[];
}
