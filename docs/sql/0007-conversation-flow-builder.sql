BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_flows (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 3 AND 120),
  description TEXT NOT NULL CHECK (char_length(description) BETWEEN 10 AND 1000),
  owner_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  lifecycle TEXT NOT NULL CHECK (lifecycle IN ('draft', 'active', 'retired')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  updated_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS chatbot_flow_versions (
  id UUID PRIMARY KEY,
  flow_id UUID NOT NULL REFERENCES chatbot_flows(id) ON DELETE RESTRICT,
  version TEXT NOT NULL UNIQUE CHECK (version ~ '^[a-z0-9][a-z0-9._-]{2,159}$'),
  graph_checksum CHAR(64) NOT NULL CHECK (graph_checksum ~ '^[a-f0-9]{64}$'),
  compiled_checksum CHAR(64) NOT NULL CHECK (compiled_checksum ~ '^[a-f0-9]{64}$'),
  graph JSONB NOT NULL CHECK (jsonb_typeof(graph) = 'object'),
  compiled_snapshot JSONB NOT NULL CHECK (jsonb_typeof(compiled_snapshot) = 'object'),
  validation_report JSONB NOT NULL CHECK (
    jsonb_typeof(validation_report) = 'object' AND validation_report->>'valid' = 'true'
  ),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  status TEXT NOT NULL CHECK (status IN ('validated', 'approved', 'published', 'retired')),
  created_by UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  published_by UUID REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL,
  approved_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  CHECK (approved_by IS NULL OR approved_by <> created_by),
  CHECK ((status IN ('approved', 'published') AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
    OR status NOT IN ('approved', 'published')),
  CHECK ((status = 'published' AND published_by IS NOT NULL AND published_at IS NOT NULL)
    OR status <> 'published')
);

CREATE INDEX IF NOT EXISTS chatbot_flow_versions_flow_idx
  ON chatbot_flow_versions (flow_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chatbot_flow_version_approvals (
  id UUID PRIMARY KEY,
  version_id UUID NOT NULL REFERENCES chatbot_flow_versions(id) ON DELETE RESTRICT,
  actor_id UUID NOT NULL REFERENCES chatbot_admin_principals(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (version_id, actor_id)
);

CREATE OR REPLACE FUNCTION chatbot_protect_flow_version_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'flow versions cannot be deleted';
  END IF;
  IF NEW.flow_id IS DISTINCT FROM OLD.flow_id
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.graph_checksum IS DISTINCT FROM OLD.graph_checksum
     OR NEW.compiled_checksum IS DISTINCT FROM OLD.compiled_checksum
     OR NEW.graph IS DISTINCT FROM OLD.graph
     OR NEW.compiled_snapshot IS DISTINCT FROM OLD.compiled_snapshot
     OR NEW.validation_report IS DISTINCT FROM OLD.validation_report
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'compiled flow snapshots are immutable';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'chatbot_flow_version_snapshot_immutable'
      AND tgrelid = 'chatbot_flow_versions'::regclass
  ) THEN
    CREATE TRIGGER chatbot_flow_version_snapshot_immutable
      BEFORE UPDATE OR DELETE ON chatbot_flow_versions
      FOR EACH ROW EXECUTE FUNCTION chatbot_protect_flow_version_snapshot();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'chatbot_flow_version_approval_immutable'
      AND tgrelid = 'chatbot_flow_version_approvals'::regclass
  ) THEN
    CREATE TRIGGER chatbot_flow_version_approval_immutable
      BEFORE UPDATE OR DELETE ON chatbot_flow_version_approvals
      FOR EACH ROW EXECUTE FUNCTION chatbot_prevent_immutable_governance_mutation();
  END IF;
END;
$$;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 7), updated_at = NOW()
WHERE singleton = TRUE;

COMMIT;
