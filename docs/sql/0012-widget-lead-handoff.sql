BEGIN;

ALTER TABLE chatbot_workspaces
  ADD COLUMN widget_allowed_origins TEXT[] NOT NULL DEFAULT '{}'::TEXT[];

-- Module 12: bind the public widget to a consented canonical conversation and
-- its transactional CRM lead event. Existing anonymous widget history remains
-- readable in the dashboard but cannot authorize new chat turns.
ALTER TABLE chatbot_widget_conversations
  ADD COLUMN canonical_conversation_id UUID REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  ADD COLUMN registration_nonce_hash TEXT,
  ADD COLUMN registration_fingerprint TEXT,
  ADD COLUMN registration_phone_hash TEXT,
  ADD COLUMN registration_rate_hash TEXT,
  ADD COLUMN last_turn_claimed_at TIMESTAMPTZ,
  ADD COLUMN chat_turn_count INTEGER NOT NULL DEFAULT 0 CHECK (chat_turn_count BETWEEN 0 AND 40);

ALTER TABLE chatbot_widget_conversations
  ADD CONSTRAINT chatbot_widget_registration_complete CHECK (
    (canonical_conversation_id IS NULL
     AND registration_nonce_hash IS NULL
     AND registration_fingerprint IS NULL
     AND registration_phone_hash IS NULL)
    OR
    (canonical_conversation_id IS NOT NULL
     AND registration_nonce_hash ~ '^[0-9a-f]{64}$'
     AND registration_fingerprint ~ '^[0-9a-f]{64}$'
     AND registration_phone_hash ~ '^[0-9a-f]{64}$')
  ),
  ADD CONSTRAINT chatbot_widget_rate_hash_valid CHECK (
    registration_rate_hash IS NULL OR registration_rate_hash ~ '^[0-9a-f]{64}$'
  );

CREATE UNIQUE INDEX chatbot_widget_canonical_conversation_unique
  ON chatbot_widget_conversations (canonical_conversation_id)
  WHERE canonical_conversation_id IS NOT NULL;
CREATE UNIQUE INDEX chatbot_widget_registration_nonce_unique
  ON chatbot_widget_conversations (workspace_id, registration_nonce_hash)
  WHERE registration_nonce_hash IS NOT NULL;
CREATE INDEX chatbot_widget_registration_hour_idx
  ON chatbot_widget_conversations (workspace_id, created_at DESC)
  WHERE registration_nonce_hash IS NOT NULL;
CREATE INDEX chatbot_widget_registration_rate_idx
  ON chatbot_widget_conversations (workspace_id, registration_rate_hash, created_at DESC)
  WHERE registration_rate_hash IS NOT NULL;
CREATE INDEX chatbot_widget_registration_phone_idx
  ON chatbot_widget_conversations (workspace_id, registration_phone_hash, created_at DESC)
  WHERE registration_phone_hash IS NOT NULL;

-- Admission rows bind a client turn UUID to one exact request fingerprint.
-- They make retries replay-safe without persisting message text outside the
-- canonical transcript.
CREATE TABLE chatbot_widget_turn_admissions (
  widget_conversation_id UUID NOT NULL
    REFERENCES chatbot_widget_conversations(id) ON DELETE RESTRICT,
  turn_id UUID NOT NULL,
  request_fingerprint CHAR(64) NOT NULL
    CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  claimed_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (widget_conversation_id, turn_id)
);

CREATE INDEX chatbot_widget_turn_admissions_claimed_idx
  ON chatbot_widget_turn_admissions (widget_conversation_id, claimed_at DESC);

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 12), updated_at = now()
WHERE singleton = TRUE;

COMMIT;


