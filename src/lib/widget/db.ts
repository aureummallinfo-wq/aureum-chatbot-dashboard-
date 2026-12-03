import "server-only";
import { randomBytes } from "node:crypto";
import { getSqlExecutor } from "@/lib/db/neon";

export type WidgetConversation = {
  id: string;
  workspace_id: string;
  visitor_id: string;
  created_at: string;
  updated_at: string;
};

export type WidgetMessage = {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

export type WidgetWorkspaceConfig = {
  workspace_id: string;
  bot_name: string;
  welcome_message: string;
  primary_color: string;
  avatar_url: string | null;
};

let tablesReady: Promise<void> | null = null;

export function ensureWidgetTablesOnce(): Promise<void> {
  if (!tablesReady) tablesReady = ensureWidgetTables().catch((e) => { tablesReady = null; throw e; });
  return tablesReady;
}

export async function ensureWidgetTables() {
  // Widget tables and columns are created by migration 0008. This function
  // is kept as a no-op so existing callers don't break. The runtime role
  // does not have CREATE/ALTER TABLE permission.
}

export function generatePublicKey(): string {
  return `pk_${randomBytes(24).toString("base64url")}`;
}

export async function getWorkspaceByPublicKey(publicKey: string) {
  const db = getSqlExecutor();
  const rows = (await db.query(
    `SELECT id, name, slug, public_key,
            widget_bot_name, widget_welcome_message,
            widget_primary_color, widget_avatar_url,
            widget_system_prompt
     FROM chatbot_workspaces WHERE public_key = $1 LIMIT 1`,
    [publicKey],
  )) as Array<{
    id: string;
    name: string;
    slug: string;
    public_key: string;
    widget_bot_name: string;
    widget_welcome_message: string;
    widget_primary_color: string;
    widget_avatar_url: string | null;
    widget_system_prompt: string;
  }>;
  return rows[0] ?? null;
}

export async function ensureWorkspacePublicKey(workspaceId: string): Promise<string> {
  const db = getSqlExecutor();
  const existing = (await db.query(
    "SELECT public_key FROM chatbot_workspaces WHERE id = $1",
    [workspaceId],
  )) as Array<{ public_key: string | null }>;

  if (existing[0]?.public_key) return existing[0].public_key;

  const key = generatePublicKey();
  await db.query(
    "UPDATE chatbot_workspaces SET public_key = $1 WHERE id = $2 AND public_key IS NULL",
    [key, workspaceId],
  );

  const updated = (await db.query(
    "SELECT public_key FROM chatbot_workspaces WHERE id = $1",
    [workspaceId],
  )) as Array<{ public_key: string }>;
  return updated[0].public_key;
}

export async function createConversation(workspaceId: string, visitorId: string): Promise<string> {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "INSERT INTO chatbot_widget_conversations (workspace_id, visitor_id) VALUES ($1, $2) RETURNING id",
    [workspaceId, visitorId],
  )) as Array<{ id: string }>;
  return rows[0].id;
}

export async function getConversation(conversationId: string, workspaceId: string) {
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT id, workspace_id, visitor_id, created_at, updated_at FROM chatbot_widget_conversations WHERE id = $1 AND workspace_id = $2 LIMIT 1",
    [conversationId, workspaceId],
  )) as WidgetConversation[];
  return rows[0] ?? null;
}

export async function getConversationMessages(conversationId: string, limit = 50): Promise<WidgetMessage[]> {
  const db = getSqlExecutor();
  return (await db.query(
    "SELECT id, conversation_id, role, content, created_at FROM chatbot_widget_messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT $2",
    [conversationId, limit],
  )) as WidgetMessage[];
}

export async function getRecentConversationMessages(conversationId: string, limit = 20): Promise<WidgetMessage[]> {
  const rows = await getSqlExecutor().query(
    "SELECT id, conversation_id, role, content, created_at FROM (" +
    "SELECT id, conversation_id, role, content, created_at FROM chatbot_widget_messages " +
    "WHERE conversation_id = $1::uuid ORDER BY created_at DESC, id DESC LIMIT $2" +
    ") recent ORDER BY created_at ASC, id ASC",
    [conversationId, Math.max(1, Math.min(limit, 20))],
  );
  return rows as WidgetMessage[];
}

export async function storeMessage(conversationId: string, role: "user" | "assistant", content: string): Promise<void> {
  const db = getSqlExecutor();
  await db.query(
    "INSERT INTO chatbot_widget_messages (conversation_id, role, content) VALUES ($1, $2, $3)",
    [conversationId, role, content],
  );
  await db.query(
    "UPDATE chatbot_widget_conversations SET updated_at = now() WHERE id = $1",
    [conversationId],
  );
}
