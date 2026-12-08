BEGIN;

-- Module 9: workspace invitation lifecycle. Runtime DML grants are in runtime-role-template.sql.
CREATE TABLE IF NOT EXISTS chatbot_workspace_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 5 AND 190),
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  token_hash CHAR(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  created_by UUID NOT NULL REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  CHECK (expires_at > created_at),
  CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS chatbot_workspace_invitations_pending_email_idx
  ON chatbot_workspace_invitations (workspace_id, email)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS chatbot_workspace_invitations_workspace_recent_idx
  ON chatbot_workspace_invitations (workspace_id, created_at DESC);

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 9), updated_at = now()
WHERE singleton = TRUE;

COMMIT;


