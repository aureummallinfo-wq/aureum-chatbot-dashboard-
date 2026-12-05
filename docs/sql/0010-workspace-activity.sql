BEGIN;

-- Module 10: durable workspace activity. Applied after 0009. The runtime may
-- append and read; triggers reject accidental edits by privileged roles.
CREATE OR REPLACE FUNCTION chatbot_workspace_activity_details_valid(payload JSONB)
RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE field_name TEXT;
DECLARE field_key TEXT;
BEGIN
  IF jsonb_typeof(payload) <> 'object' OR octet_length(payload::text) > 512
     OR payload - ARRAY['fromRole', 'toRole', 'changedFields', 'submittedFields'] <> '{}'::jsonb THEN
    RETURN FALSE;
  END IF;
  IF payload ? 'fromRole' AND (
    jsonb_typeof(payload -> 'fromRole') <> 'string'
    OR payload ->> 'fromRole' NOT IN ('owner', 'admin', 'member')
  ) THEN RETURN FALSE; END IF;
  IF payload ? 'toRole' AND (
    jsonb_typeof(payload -> 'toRole') <> 'string'
    OR payload ->> 'toRole' NOT IN ('owner', 'admin', 'member')
  ) THEN RETURN FALSE; END IF;
  FOR field_key IN SELECT unnest(ARRAY['changedFields', 'submittedFields']) LOOP
    IF payload ? field_key THEN
      IF jsonb_typeof(payload -> field_key) <> 'array' THEN RETURN FALSE; END IF;
      IF jsonb_array_length(payload -> field_key) > 8 THEN RETURN FALSE; END IF;
      FOR field_name IN SELECT jsonb_array_elements_text(payload -> field_key) LOOP
        IF field_name IS NULL OR field_name NOT IN (
          'name', 'botName', 'welcomeMessage', 'primaryColor', 'avatarUrl', 'systemPrompt'
        ) THEN RETURN FALSE; END IF;
        IF field_key = 'submittedFields' AND field_name NOT IN (
          'botName', 'welcomeMessage', 'primaryColor', 'avatarUrl'
        ) THEN RETURN FALSE; END IF;
      END LOOP;
    END IF;
  END LOOP;
  RETURN TRUE;
END;
$$;

CREATE TABLE IF NOT EXISTS chatbot_workspace_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE RESTRICT,
  actor_user_id UUID NOT NULL REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN (
    'team.invitation.issued', 'team.invitation.revoked', 'team.invitation.accepted',
    'team.member.role_changed', 'team.member.removed', 'workspace.renamed',
    'profile.updated', 'widget.settings.updated', 'widget.prompt.updated',
    'knowledge.document.ready', 'knowledge.document.deleted'
  )),
  resource_type TEXT NOT NULL CHECK (resource_type IN (
    'invitation', 'member', 'workspace', 'profile', 'widget', 'knowledge_document'
  )),
  resource_id UUID NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
    CHECK (chatbot_workspace_activity_details_valid(details)),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CHECK (NOT (details ? 'submittedFields') OR action = 'widget.settings.updated'),
  CHECK (
    (action LIKE 'team.invitation.%' AND resource_type = 'invitation') OR
    (action LIKE 'team.member.%' AND resource_type = 'member') OR
    (action = 'workspace.renamed' AND resource_type = 'workspace') OR
    (action = 'profile.updated' AND resource_type = 'profile') OR
    (action LIKE 'widget.%' AND resource_type = 'widget') OR
    (action LIKE 'knowledge.document.%' AND resource_type = 'knowledge_document')
  )
);

CREATE OR REPLACE FUNCTION chatbot_workspace_activity_append_only()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Database-owned identity and time prevent caller-supplied ordering/IDs.
    NEW.id := gen_random_uuid();
    NEW.occurred_at := clock_timestamp();
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Workspace activity is append-only' USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS chatbot_workspace_activity_immutable ON chatbot_workspace_activity;
CREATE TRIGGER chatbot_workspace_activity_immutable
BEFORE INSERT OR UPDATE OR DELETE ON chatbot_workspace_activity
FOR EACH ROW EXECUTE FUNCTION chatbot_workspace_activity_append_only();

DROP TRIGGER IF EXISTS chatbot_workspace_activity_no_truncate ON chatbot_workspace_activity;
CREATE TRIGGER chatbot_workspace_activity_no_truncate
BEFORE TRUNCATE ON chatbot_workspace_activity
FOR EACH STATEMENT EXECUTE FUNCTION chatbot_workspace_activity_append_only();

CREATE INDEX IF NOT EXISTS chatbot_workspace_activity_timeline_idx
  ON chatbot_workspace_activity (workspace_id, occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS chatbot_workspace_activity_action_idx
  ON chatbot_workspace_activity (workspace_id, action, occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS chatbot_workspace_activity_actor_idx
  ON chatbot_workspace_activity (workspace_id, actor_user_id, occurred_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS chatbot_workspace_activity_resource_idx
  ON chatbot_workspace_activity (workspace_id, resource_type, occurred_at DESC, id DESC);

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 10), updated_at = now()
WHERE singleton = TRUE;

COMMIT;


