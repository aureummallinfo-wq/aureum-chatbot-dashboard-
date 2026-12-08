-- 0015: Performance indexes for dashboard queries
-- Run as neondb_owner against aureum_chatbot

BEGIN;

CREATE INDEX IF NOT EXISTS idx_conversations_created_at
  ON chatbot_conversations (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_widget_conversations_workspace
  ON chatbot_widget_conversations (workspace_id, canonical_conversation_id);

CREATE INDEX IF NOT EXISTS idx_channel_conversations_workspace
  ON chatbot_channel_conversations (workspace_id, canonical_conversation_id);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON chatbot_messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_workspace_members_user
  ON chatbot_workspace_members (user_id, workspace_id);

CREATE INDEX IF NOT EXISTS idx_workspace_activity_workspace
  ON chatbot_workspace_activity (workspace_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_document
  ON chatbot_knowledge_chunks (document_id);

CREATE INDEX IF NOT EXISTS idx_conversations_status
  ON chatbot_conversations (status, expires_at)
  WHERE status = 'active';

COMMIT;

