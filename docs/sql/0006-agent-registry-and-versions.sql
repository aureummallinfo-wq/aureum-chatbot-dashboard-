BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_agents (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 3 AND 120),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 10 AND 1000),
  owner_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  lifecycle TEXT NOT NULL CHECK (lifecycle IN ('draft', 'active', 'retired')),
  supported_channels JSONB NOT NULL CHECK (
    jsonb_typeof(supported_channels) = 'array' AND jsonb_array_length(supported_channels) BETWEEN 1 AND 4
  ),
  revision INTEGER NOT NULL CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  updated_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS chatbot_agent_versions (
  id UUID PRIMARY KEY,
  agent_id UUID NOT NULL REFERENCES chatbot_agents(id) ON DELETE RESTRICT,
  version TEXT NOT NULL CHECK (version ~ '^[a-z0-9][a-z0-9._-]{2,79}$'),
  checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  status TEXT NOT NULL CHECK (status IN ('draft', 'pending_approval', 'approved', 'published', 'retired')),
  created_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  published_by UUID REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  UNIQUE (agent_id, version),
  CHECK (approved_by IS NULL OR approved_by <> created_by),
  CHECK ((status IN ('approved', 'published') AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
    OR status NOT IN ('approved', 'published')),
  CHECK ((status = 'published' AND published_by IS NOT NULL AND published_at IS NOT NULL)
    OR status <> 'published')
);

CREATE INDEX IF NOT EXISTS chatbot_agent_versions_agent_idx
  ON chatbot_agent_versions (agent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chatbot_agent_version_approvals (
  id UUID PRIMARY KEY,
  version_id UUID NOT NULL REFERENCES chatbot_agent_versions(id) ON DELETE RESTRICT,
  actor_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (version_id, actor_id)
);

CREATE TABLE IF NOT EXISTS chatbot_agent_deployments (
  environment TEXT NOT NULL CHECK (environment IN ('staging', 'production')),
  channel TEXT NOT NULL CHECK (channel IN ('website', 'whatsapp', 'messenger', 'instagram')),
  agent_id UUID NOT NULL REFERENCES chatbot_agents(id) ON DELETE RESTRICT,
  version_id UUID NOT NULL REFERENCES chatbot_agent_versions(id) ON DELETE RESTRICT,
  generation INTEGER NOT NULL CHECK (generation > 0),
  deployed_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  deployed_at TIMESTAMPTZ NOT NULL,
  rollback_from_version_id UUID REFERENCES chatbot_agent_versions(id) ON DELETE RESTRICT,
  PRIMARY KEY (environment, channel)
);

CREATE TABLE IF NOT EXISTS chatbot_agent_deployment_history (
  id UUID PRIMARY KEY,
  environment TEXT NOT NULL CHECK (environment IN ('staging', 'production')),
  channel TEXT NOT NULL CHECK (channel IN ('website', 'whatsapp', 'messenger', 'instagram')),
  agent_id UUID NOT NULL REFERENCES chatbot_agents(id) ON DELETE RESTRICT,
  version_id UUID NOT NULL REFERENCES chatbot_agent_versions(id) ON DELETE RESTRICT,
  generation INTEGER NOT NULL CHECK (generation > 0),
  action TEXT NOT NULL CHECK (action IN ('deploy', 'rollback')),
  actor_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 10 AND 1000),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (environment, channel, generation)
);

CREATE INDEX IF NOT EXISTS chatbot_agent_deployment_history_lookup_idx
  ON chatbot_agent_deployment_history (environment, channel, created_at DESC);

ALTER TABLE chatbot_conversations
  ADD COLUMN IF NOT EXISTS agent_id UUID REFERENCES chatbot_agents(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS agent_slug TEXT NOT NULL DEFAULT 'legacy-session-agent',
  ADD COLUMN IF NOT EXISTS agent_version_id UUID REFERENCES chatbot_agent_versions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS agent_version TEXT NOT NULL DEFAULT 'legacy.unversioned',
  ADD COLUMN IF NOT EXISTS agent_snapshot_checksum CHAR(64) NOT NULL DEFAULT '0000000000000000000000000000000000000000000000000000000000000000',
  ADD COLUMN IF NOT EXISTS agent_environment TEXT NOT NULL DEFAULT 'production'
    CHECK (agent_environment IN ('staging', 'production')),
  ADD COLUMN IF NOT EXISTS agent_deployment_generation INTEGER NOT NULL DEFAULT 1
    CHECK (agent_deployment_generation > 0);

ALTER TABLE chatbot_operational_events
  ADD COLUMN IF NOT EXISTS agent_context TEXT NOT NULL DEFAULT 'not_applicable'
    CHECK (agent_context IN ('tagged', 'not_applicable', 'unavailable')),
  ADD COLUMN IF NOT EXISTS agent_version_id UUID REFERENCES chatbot_agent_versions(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS agent_version TEXT;

CREATE OR REPLACE FUNCTION chatbot_protect_agent_version_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'agent versions cannot be deleted';
  END IF;
  IF NEW.agent_id IS DISTINCT FROM OLD.agent_id
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.checksum IS DISTINCT FROM OLD.checksum
     OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'agent version snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'chatbot_agent_version_snapshot_immutable'
      AND tgrelid = 'chatbot_agent_versions'::regclass
  ) THEN
    CREATE TRIGGER chatbot_agent_version_snapshot_immutable
      BEFORE UPDATE OR DELETE ON chatbot_agent_versions
      FOR EACH ROW EXECUTE FUNCTION chatbot_protect_agent_version_snapshot();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'chatbot_agent_version_approval_immutable'
      AND tgrelid = 'chatbot_agent_version_approvals'::regclass
  ) THEN
    CREATE TRIGGER chatbot_agent_version_approval_immutable
      BEFORE UPDATE OR DELETE ON chatbot_agent_version_approvals
      FOR EACH ROW EXECUTE FUNCTION chatbot_prevent_immutable_governance_mutation();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'chatbot_agent_deployment_history_immutable'
      AND tgrelid = 'chatbot_agent_deployment_history'::regclass
  ) THEN
    CREATE TRIGGER chatbot_agent_deployment_history_immutable
      BEFORE UPDATE OR DELETE ON chatbot_agent_deployment_history
      FOR EACH ROW EXECUTE FUNCTION chatbot_prevent_immutable_governance_mutation();
  END IF;
END;
$$;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 6), updated_at = NOW()
WHERE singleton = TRUE;

COMMIT;
