BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_admin_principals (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND char_length(email) BETWEEN 5 AND 190),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 120),
  role TEXT NOT NULL CHECK (role IN (
    'super_admin', 'ai_manager', 'content_editor', 'release_approver', 'integration_manager', 'auditor'
  )),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS chatbot_admin_api_keys (
  id UUID PRIMARY KEY,
  principal_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  key_hash CHAR(64) NOT NULL UNIQUE CHECK (key_hash ~ '^[a-f0-9]{64}$'),
  label TEXT NOT NULL CHECK (char_length(label) BETWEEN 2 AND 120),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS chatbot_admin_api_keys_active_idx
  ON chatbot_admin_api_keys (key_hash, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS chatbot_studio_documents (
  id UUID PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('knowledge_base', 'response_policy', 'system_prompt')),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  current_revision INTEGER NOT NULL CHECK (current_revision > 0),
  checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  status TEXT NOT NULL CHECK (status IN ('draft', 'pending_approval', 'approved', 'published')),
  updated_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS chatbot_studio_document_revisions (
  id UUID PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES chatbot_studio_documents(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL CHECK (revision > 0),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  created_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (document_id, revision)
);

CREATE TABLE IF NOT EXISTS chatbot_studio_releases (
  id UUID PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES chatbot_studio_documents(id) ON DELETE RESTRICT,
  revision INTEGER NOT NULL,
  version TEXT NOT NULL UNIQUE CHECK (version ~ '^[a-z0-9][a-z0-9._-]{2,79}$'),
  checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  content_snapshot JSONB NOT NULL CHECK (jsonb_typeof(content_snapshot) = 'object'),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
  status TEXT NOT NULL CHECK (status IN ('pending_approval', 'approved', 'published', 'rejected')),
  created_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  published_by UUID REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  FOREIGN KEY (document_id, revision)
    REFERENCES chatbot_studio_document_revisions(document_id, revision) ON DELETE RESTRICT,
  CHECK ((status IN ('approved', 'published') AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
    OR status NOT IN ('approved', 'published')),
  CHECK ((status = 'published' AND published_by IS NOT NULL AND published_at IS NOT NULL)
    OR status <> 'published'),
  CHECK (approved_by IS NULL OR approved_by <> created_by)
);

CREATE INDEX IF NOT EXISTS chatbot_studio_releases_status_idx
  ON chatbot_studio_releases (status, created_at DESC);

CREATE TABLE IF NOT EXISTS chatbot_studio_release_approvals (
  id UUID PRIMARY KEY,
  release_id UUID NOT NULL REFERENCES chatbot_studio_releases(id) ON DELETE RESTRICT,
  actor_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (release_id, actor_id)
);

CREATE TABLE IF NOT EXISTS chatbot_studio_integrations (
  id UUID PRIMARY KEY,
  integration_key TEXT NOT NULL UNIQUE CHECK (integration_key ~ '^[a-z][a-z0-9_-]{2,62}$'),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 120),
  kind TEXT NOT NULL CHECK (kind IN ('channel', 'crm', 'ai_provider', 'vector_store', 'notification')),
  status TEXT NOT NULL CHECK (status IN ('planned', 'configured', 'disabled')),
  endpoint_origin TEXT,
  secret_ref TEXT CHECK (secret_ref IS NULL OR secret_ref ~ '^[A-Z][A-Z0-9_]{2,127}$'),
  settings JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  revision INTEGER NOT NULL CHECK (revision > 0),
  updated_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS chatbot_studio_audit_log (
  id UUID PRIMARY KEY,
  request_id UUID NOT NULL,
  actor_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (char_length(action) BETWEEN 3 AND 120),
  resource_type TEXT NOT NULL CHECK (char_length(resource_type) BETWEEN 3 AND 80),
  resource_id UUID NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'denied', 'failed')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS chatbot_studio_audit_actor_idx
  ON chatbot_studio_audit_log (actor_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS chatbot_studio_audit_resource_idx
  ON chatbot_studio_audit_log (resource_type, resource_id, occurred_at ASC);

CREATE OR REPLACE FUNCTION chatbot_prevent_immutable_governance_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'immutable governance records cannot be updated or deleted';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'chatbot_studio_revision_immutable'
      AND tgrelid = 'chatbot_studio_document_revisions'::regclass
  ) THEN
    CREATE TRIGGER chatbot_studio_revision_immutable
      BEFORE UPDATE OR DELETE ON chatbot_studio_document_revisions
      FOR EACH ROW EXECUTE FUNCTION chatbot_prevent_immutable_governance_mutation();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'chatbot_studio_approval_immutable'
      AND tgrelid = 'chatbot_studio_release_approvals'::regclass
  ) THEN
    CREATE TRIGGER chatbot_studio_approval_immutable
      BEFORE UPDATE OR DELETE ON chatbot_studio_release_approvals
      FOR EACH ROW EXECUTE FUNCTION chatbot_prevent_immutable_governance_mutation();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'chatbot_studio_audit_immutable'
      AND tgrelid = 'chatbot_studio_audit_log'::regclass
  ) THEN
    CREATE TRIGGER chatbot_studio_audit_immutable
      BEFORE UPDATE OR DELETE ON chatbot_studio_audit_log
      FOR EACH ROW EXECUTE FUNCTION chatbot_prevent_immutable_governance_mutation();
  END IF;
END;
$$;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 5), updated_at = NOW()
WHERE singleton = TRUE;

COMMIT;
