BEGIN;

-- Module 15: channel-agnostic external conversation bindings and webhook
-- deduplication. WhatsApp uses the canonical session service while provider
-- identifiers remain outside the customer transcript.
CREATE TABLE IF NOT EXISTS chatbot_channel_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'messenger', 'instagram')),
  external_account_id TEXT NOT NULL CHECK (char_length(external_account_id) BETWEEN 1 AND 190),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel, external_account_id)
);

CREATE INDEX IF NOT EXISTS chatbot_channel_connections_workspace_idx
  ON chatbot_channel_connections (workspace_id, channel, active);

CREATE TABLE IF NOT EXISTS chatbot_channel_conversations (
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'messenger', 'instagram')),
  external_conversation_id TEXT NOT NULL CHECK (char_length(external_conversation_id) BETWEEN 1 AND 190),
  canonical_conversation_id UUID NOT NULL REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  session_token_hash CHAR(64) NOT NULL CHECK (session_token_hash ~ '^[a-f0-9]{64}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, channel, external_conversation_id),
  UNIQUE (canonical_conversation_id)
);

CREATE INDEX IF NOT EXISTS chatbot_channel_conversations_canonical_idx
  ON chatbot_channel_conversations (canonical_conversation_id);

CREATE TABLE IF NOT EXISTS chatbot_channel_messages (
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'messenger', 'instagram')),
  external_message_id TEXT NOT NULL CHECK (char_length(external_message_id) BETWEEN 1 AND 190),
  canonical_conversation_id UUID NOT NULL REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (channel, external_message_id)
);

CREATE INDEX IF NOT EXISTS chatbot_channel_messages_workspace_idx
  ON chatbot_channel_messages (workspace_id, received_at DESC);

GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_channel_connections,
  chatbot_channel_conversations,
  chatbot_channel_messages
TO chatbot_runtime;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 14), updated_at = now()
WHERE singleton = TRUE;

COMMIT;

