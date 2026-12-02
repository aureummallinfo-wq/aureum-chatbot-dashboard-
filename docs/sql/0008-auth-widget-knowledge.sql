BEGIN;

-- =============================================================================
-- Migration 0008: Authentication, Widget, and Knowledge tables
-- =============================================================================
-- Adds the tables that the runtime previously created with IF NOT EXISTS.
-- After this migration, runtime CREATE TABLE calls are removed.

-- ---------------------------------------------------------------------------
-- Authentication
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS chatbot_workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chatbot_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  workspace_id UUID REFERENCES chatbot_workspaces(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chatbot_workspace_members (
  user_id UUID NOT NULL REFERENCES chatbot_users(id),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, workspace_id)
);

-- ---------------------------------------------------------------------------
-- Widget configuration columns on chatbot_workspaces
-- ---------------------------------------------------------------------------

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS public_key TEXT UNIQUE;

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS widget_bot_name TEXT NOT NULL DEFAULT 'Aureum Assistant';

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS widget_welcome_message TEXT NOT NULL DEFAULT 'Hi! How can I help you today?';

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS widget_primary_color TEXT NOT NULL DEFAULT '#6366f1';

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS widget_avatar_url TEXT;

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS widget_system_prompt TEXT NOT NULL DEFAULT '';

-- ---------------------------------------------------------------------------
-- Widget conversations and messages
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS chatbot_widget_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  visitor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_widget_conversations_workspace
  ON chatbot_widget_conversations (workspace_id);

CREATE INDEX IF NOT EXISTS idx_widget_conversations_visitor
  ON chatbot_widget_conversations (visitor_id);

CREATE TABLE IF NOT EXISTS chatbot_widget_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES chatbot_widget_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_widget_messages_conversation
  ON chatbot_widget_messages (conversation_id, created_at ASC);

-- ---------------------------------------------------------------------------
-- Knowledge base documents and chunks
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS chatbot_knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  chunk_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'error')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_documents_workspace
  ON chatbot_knowledge_documents (workspace_id);

CREATE TABLE IF NOT EXISTS chatbot_knowledge_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES chatbot_knowledge_documents(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  token_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_workspace
  ON chatbot_knowledge_chunks (workspace_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_document
  ON chatbot_knowledge_chunks (document_id, chunk_index);

-- ---------------------------------------------------------------------------
-- Bump schema version
-- ---------------------------------------------------------------------------

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 8), updated_at = NOW()
WHERE singleton = TRUE;

COMMIT;
