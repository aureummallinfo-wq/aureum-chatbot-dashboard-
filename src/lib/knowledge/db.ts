import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";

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
  created_at: string;
  updated_at: string;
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
  // Knowledge tables are created by migration 0008. This function is kept
  // as a no-op so existing callers don't break. The runtime role does not
  // have CREATE TABLE permission.
}

export async function insertDocument(
  workspaceId: string,
  title: string,
  category: string,
  fileName: string,
  fileType: string,
  content: string,
): Promise<string> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    `INSERT INTO chatbot_knowledge_documents (workspace_id, title, category, file_name, file_type, content, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'processing')
     RETURNING id`,
    [workspaceId, title, category, fileName, fileType, content],
  )) as Array<{ id: string }>;
  return rows[0].id;
}

export async function insertChunks(
  documentId: string,
  workspaceId: string,
  actorId: string,
  chunks: Array<{ content: string; tokenCount: number }>,
): Promise<void> {
  const db = getSqlExecutor();
  for (let i = 0; i < chunks.length; i++) {
    await db.query(
      `INSERT INTO chatbot_knowledge_chunks (document_id, workspace_id, chunk_index, content, token_count)
       VALUES ($1, $2, $3, $4, $5)`,
      [documentId, workspaceId, i, chunks[i].content, chunks[i].tokenCount],
    );
  }
  const ready = await db.query(
    [
      "WITH changed AS (",
      "UPDATE chatbot_knowledge_documents SET chunk_count = $1, status = 'ready', updated_at = now()",
      "WHERE id = $2 AND workspace_id = $3 AND status = 'processing'",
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
    `UPDATE chatbot_knowledge_documents SET status = 'error', updated_at = now() WHERE id = $1`,
    [documentId],
  );
}

export async function listDocuments(workspaceId: string): Promise<KnowledgeDocument[]> {
  const db = getSqlExecutor();
  return (await db.query(
    `SELECT id, workspace_id, title, category, file_name, file_type,
            '' AS content, chunk_count, status, created_at, updated_at
     FROM chatbot_knowledge_documents
     WHERE workspace_id = $1
     ORDER BY created_at DESC`,
    [workspaceId],
  )) as KnowledgeDocument[];
}

export async function getDocument(documentId: string, workspaceId: string): Promise<KnowledgeDocument | null> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    `SELECT id, workspace_id, title, category, file_name, file_type, content, chunk_count, status, created_at, updated_at
     FROM chatbot_knowledge_documents
     WHERE id = $1 AND workspace_id = $2 LIMIT 1`,
    [documentId, workspaceId],
  )) as KnowledgeDocument[];
  return rows[0] ?? null;
}

export async function deleteDocument(documentId: string, workspaceId: string, actorId: string): Promise<boolean> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    [
      "WITH changed AS (",
      "DELETE FROM chatbot_knowledge_documents WHERE id = $1 AND workspace_id = $2",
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
  // Extract literal words in every supported script. Punctuation such as % or _
  // must never become a LIKE wildcard that turns a no-evidence query into a hit.
  const searchTerms = (query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((term) => Array.from(term).length > 2)
    .slice(0, 10);

  if (searchTerms.length === 0) return [];

  const likeConditions = searchTerms.map((_, i) => `LOWER(c.content) LIKE $${i + 2}`).join(" OR ");
  const params: unknown[] = [workspaceId, ...searchTerms.map((t) => `%${t}%`)];

  return (await db.query(
    `SELECT c.id, c.document_id, c.workspace_id, c.chunk_index, c.content, c.token_count, c.created_at
     FROM chatbot_knowledge_chunks c
     JOIN chatbot_knowledge_documents d ON d.id = c.document_id AND d.workspace_id = $1
     WHERE c.workspace_id = $1 AND d.status = 'ready' AND (${likeConditions})
     ORDER BY c.token_count ASC
     LIMIT ${limit}`,
    params,
  )) as KnowledgeChunk[];
}
