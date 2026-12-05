BEGIN;

-- Module 11: workspace API tokens. Apply after 0009 and 0010.
-- The database stores only SHA-256 digests; a raw secret is shown once in the
-- dashboard response and never appears in audit details or SQL diagnostics.
-- A new epoch on access loss prevents old tokens from reactivating after promotion
-- or removal/re-invitation, even if issuance and role change race.
ALTER TABLE chatbot_workspace_members
  ADD COLUMN token_epoch UUID NOT NULL DEFAULT gen_random_uuid();

CREATE TABLE chatbot_workspace_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE RESTRICT,
  created_by UUID NOT NULL REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  creator_epoch UUID NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  token_prefix TEXT NOT NULL CHECK (token_prefix ~ '^aur_live_[A-Za-z0-9_-]{8}$'),
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  scope TEXT NOT NULL CHECK (scope = 'analytics:read'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  expires_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  rotated_from_id UUID REFERENCES chatbot_workspace_tokens(id) ON DELETE RESTRICT,
  CHECK (expires_at > created_at)
);

CREATE INDEX chatbot_workspace_tokens_workspace_created_idx
  ON chatbot_workspace_tokens (workspace_id, created_at DESC, id DESC);
CREATE INDEX chatbot_workspace_tokens_workspace_active_idx
  ON chatbot_workspace_tokens (workspace_id, expires_at)
  WHERE revoked_at IS NULL;

-- Replace only the three CHECKs introduced by 0010. Keep its append-only
-- trigger, bounded details validator, and submittedFields rule intact.
ALTER TABLE chatbot_workspace_activity
  DROP CONSTRAINT chatbot_workspace_activity_action_check,
  DROP CONSTRAINT chatbot_workspace_activity_resource_type_check,
  DROP CONSTRAINT chatbot_workspace_activity_check1;

ALTER TABLE chatbot_workspace_activity
  ADD CONSTRAINT chatbot_workspace_activity_action_allowed CHECK (action IN (
    'team.invitation.issued', 'team.invitation.revoked', 'team.invitation.accepted',
    'team.member.role_changed', 'team.member.removed', 'workspace.renamed',
    'profile.updated', 'widget.settings.updated', 'widget.prompt.updated',
    'knowledge.document.ready', 'knowledge.document.deleted',
    'api_key.created', 'api_key.rotated', 'api_key.revoked'
  )),
  ADD CONSTRAINT chatbot_workspace_activity_resource_allowed CHECK (resource_type IN (
    'invitation', 'member', 'workspace', 'profile', 'widget',
    'knowledge_document', 'workspace_token'
  )),
  ADD CONSTRAINT chatbot_workspace_activity_action_resource_match CHECK (
    (action LIKE 'team.invitation.%' AND resource_type = 'invitation') OR
    (action LIKE 'team.member.%' AND resource_type = 'member') OR
    (action = 'workspace.renamed' AND resource_type = 'workspace') OR
    (action = 'profile.updated' AND resource_type = 'profile') OR
    (action LIKE 'widget.%' AND resource_type = 'widget') OR
    (action LIKE 'knowledge.document.%' AND resource_type = 'knowledge_document') OR
    (action LIKE 'api_key.%' AND resource_type = 'workspace_token')
  );

REVOKE ALL ON TABLE chatbot_workspace_tokens FROM PUBLIC;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 11), updated_at = now()
WHERE singleton = TRUE;

COMMIT;


