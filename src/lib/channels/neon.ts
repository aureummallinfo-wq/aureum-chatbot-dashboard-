import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { getSqlExecutor } from "@/lib/db/neon";
import { hashSessionToken } from "@/lib/sessions/service";
import type { Channel } from "@/lib/platform/contract";

export type ChannelWorkspace = {
  id: string;
  name: string;
  widget_bot_name: string;
  widget_system_prompt: string | null;
};

export type ChannelConversation = {
  canonical_conversation_id: string;
  session_token_hash: string;
};

export function channelSessionToken(channel: Channel, workspaceId: string, externalConversationId: string) {
  const secret = process.env.CHATBOT_CHANNEL_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("CHATBOT_CHANNEL_SECRET is not configured.");
  return createHmac("sha256", secret)
    .update(`${channel}:${workspaceId}:${externalConversationId}`, "utf8")
    .digest("base64url");
}

export async function resolveChannelWorkspace(channel: Channel, externalAccountId: string) {
  const db = getSqlExecutor();
  try {
    const rows = (await db.query(
      `SELECT w.id, w.name, w.widget_bot_name, w.widget_system_prompt
       FROM chatbot_channel_connections connection
       JOIN chatbot_workspaces w ON w.id = connection.workspace_id
       WHERE connection.channel = $1 AND connection.external_account_id = $2
         AND connection.active = TRUE
       LIMIT 1`,
      [channel, externalAccountId],
    )) as ChannelWorkspace[];
    if (rows[0]) return rows[0];
  } catch {
    // The environment fallback keeps a single-number WhatsApp deployment
    // bootable while migration 0014 is being rolled out.
  }

  const fallbackId = process.env.WHATSAPP_WORKSPACE_ID?.trim();
  if (!fallbackId || !z.uuid().safeParse(fallbackId).success) return null;
  const rows = (await db.query(
    `SELECT id, name, widget_bot_name, widget_system_prompt
     FROM chatbot_workspaces WHERE id = $1 LIMIT 1`,
    [fallbackId],
  )) as ChannelWorkspace[];
  return rows[0] ?? null;
}

export async function findChannelConversation(
  workspaceId: string,
  channel: Channel,
  externalConversationId: string,
) {
  const rows = (await getSqlExecutor().query(
    `SELECT canonical_conversation_id, session_token_hash
     FROM chatbot_channel_conversations
     WHERE workspace_id = $1 AND channel = $2 AND external_conversation_id = $3
     LIMIT 1`,
    [workspaceId, channel, externalConversationId],
  )) as ChannelConversation[];
  return rows[0] ?? null;
}

export async function bindChannelConversation(input: {
  workspaceId: string;
  channel: Channel;
  externalConversationId: string;
  canonicalConversationId: string;
  sessionToken: string;
}) {
  const rows = (await getSqlExecutor().query(
    `INSERT INTO chatbot_channel_conversations
       (workspace_id, channel, external_conversation_id, canonical_conversation_id, session_token_hash)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (workspace_id, channel, external_conversation_id) DO NOTHING
     RETURNING canonical_conversation_id, session_token_hash`,
    [
      input.workspaceId,
      input.channel,
      input.externalConversationId,
      input.canonicalConversationId,
      hashSessionToken(input.sessionToken),
    ],
  )) as ChannelConversation[];
  return rows[0] ?? findChannelConversation(input.workspaceId, input.channel, input.externalConversationId);
}

export async function claimChannelMessage(input: {
  workspaceId: string;
  channel: Channel;
  externalMessageId: string;
  canonicalConversationId: string;
}) {
  const rows = (await getSqlExecutor().query(
    `INSERT INTO chatbot_channel_messages
       (workspace_id, channel, external_message_id, canonical_conversation_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (channel, external_message_id) DO NOTHING
     RETURNING external_message_id`,
    [input.workspaceId, input.channel, input.externalMessageId, input.canonicalConversationId],
  )) as Array<{ external_message_id: string }>;
  return rows.length > 0;
}

