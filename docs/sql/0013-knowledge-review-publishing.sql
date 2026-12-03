BEGIN;

-- Module 14: uploaded and processed knowledge is a draft, never live by default.
-- All pre-existing ready documents default to draft, so migration fails closed.
ALTER TABLE chatbot_knowledge_documents
  ADD COLUMN review_status TEXT NOT NULL DEFAULT 'draft'
    CONSTRAINT chatbot_knowledge_review_status_allowed
      CHECK (review_status IN ('draft', 'in_review', 'published', 'rejected', 'withdrawn')),
  ADD COLUMN uploaded_by UUID REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  ADD COLUMN submitted_by UUID REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  ADD COLUMN submitted_at TIMESTAMPTZ,
  ADD COLUMN reviewed_by UUID REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  ADD COLUMN reviewed_at TIMESTAMPTZ,
  ADD COLUMN published_at TIMESTAMPTZ,
  ADD COLUMN expires_at TIMESTAMPTZ,
  ADD COLUMN review_note TEXT
    CONSTRAINT chatbot_knowledge_review_note_bounded CHECK (char_length(review_note) <= 500);

ALTER TABLE chatbot_knowledge_documents
  ADD CONSTRAINT chatbot_knowledge_review_provenance CHECK (
    (review_status = 'draft' AND submitted_by IS NULL AND submitted_at IS NULL)
    OR (review_status <> 'draft' AND submitted_by IS NOT NULL AND submitted_at IS NOT NULL)
  ),
  ADD CONSTRAINT chatbot_knowledge_review_independent CHECK (
    review_status NOT IN ('published', 'rejected')
    OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND reviewed_by <> submitted_by
        AND (uploaded_by IS NULL OR reviewed_by <> uploaded_by))
  );

CREATE UNIQUE INDEX chatbot_knowledge_document_workspace_identity
  ON chatbot_knowledge_documents (id, workspace_id);

CREATE INDEX chatbot_knowledge_review_queue_idx
  ON chatbot_knowledge_documents (workspace_id, review_status, created_at DESC, id DESC);

CREATE INDEX chatbot_knowledge_live_idx
  ON chatbot_knowledge_documents (workspace_id, expires_at)
  WHERE review_status = 'published' AND status = 'ready';

CREATE TABLE chatbot_knowledge_review_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE RESTRICT,
  document_id UUID NOT NULL,
  actor_user_id UUID NOT NULL REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('submit', 'publish', 'reject', 'withdraw')),
  note TEXT CHECK (char_length(note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT chatbot_knowledge_review_document_workspace_fk
    FOREIGN KEY (document_id, workspace_id)
    REFERENCES chatbot_knowledge_documents(id, workspace_id) ON DELETE RESTRICT
);

CREATE INDEX chatbot_knowledge_review_events_document_idx
  ON chatbot_knowledge_review_events (workspace_id, document_id, created_at DESC, id DESC);

CREATE FUNCTION chatbot_knowledge_review_event_stamp()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.id := gen_random_uuid();
  NEW.created_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER chatbot_knowledge_review_event_stamp
  BEFORE INSERT ON chatbot_knowledge_review_events
  FOR EACH ROW EXECUTE FUNCTION chatbot_knowledge_review_event_stamp();

CREATE FUNCTION chatbot_knowledge_review_events_immutable()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Knowledge review events are append-only';
END;
$$;

CREATE TRIGGER chatbot_knowledge_review_events_immutable
  BEFORE UPDATE OR DELETE ON chatbot_knowledge_review_events
  FOR EACH ROW EXECUTE FUNCTION chatbot_knowledge_review_events_immutable();

CREATE TRIGGER chatbot_knowledge_review_events_no_truncate
  BEFORE TRUNCATE ON chatbot_knowledge_review_events
  FOR EACH STATEMENT EXECUTE FUNCTION chatbot_knowledge_review_events_immutable();

-- Review freezes the exact source and chunks that the reviewer saw. This
-- trigger allows review-state metadata transitions but rejects source edits.
CREATE FUNCTION chatbot_knowledge_document_source_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF (OLD.review_status <> 'draft' OR NEW.review_status <> 'draft') AND (
    NEW.workspace_id, NEW.title, NEW.category, NEW.file_name, NEW.file_type,
    NEW.content, NEW.chunk_count, NEW.status
  ) IS DISTINCT FROM (
    OLD.workspace_id, OLD.title, OLD.category, OLD.file_name, OLD.file_type,
    OLD.content, OLD.chunk_count, OLD.status
  ) THEN
    RAISE EXCEPTION 'Submitted knowledge source is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER chatbot_knowledge_document_source_guard
  BEFORE UPDATE ON chatbot_knowledge_documents
  FOR EACH ROW EXECUTE FUNCTION chatbot_knowledge_document_source_guard();

-- Share-locking the parent row serializes chunk writes with a concurrent
-- submit, and prevents content changing after the reviewer begins review.
CREATE FUNCTION chatbot_knowledge_chunk_source_guard()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE parent_status TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT review_status INTO parent_status
    FROM chatbot_knowledge_documents WHERE id = OLD.document_id
    FOR SHARE;
    -- A cascading delete of an unreviewed draft may already hide its parent.
    IF FOUND AND parent_status <> 'draft' THEN
      RAISE EXCEPTION 'Submitted knowledge chunks are immutable';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT review_status INTO parent_status
    FROM chatbot_knowledge_documents WHERE id = OLD.document_id
    FOR SHARE;
    IF NOT FOUND OR parent_status <> 'draft' THEN
      RAISE EXCEPTION 'Submitted knowledge chunks are immutable';
    END IF;
  END IF;

  SELECT review_status INTO parent_status
  FROM chatbot_knowledge_documents
  WHERE id = NEW.document_id AND workspace_id = NEW.workspace_id
  FOR SHARE;
  IF NOT FOUND OR parent_status <> 'draft' THEN
    RAISE EXCEPTION 'Knowledge chunks require a matching draft document';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER chatbot_knowledge_chunk_source_guard
  BEFORE INSERT OR UPDATE OR DELETE ON chatbot_knowledge_chunks
  FOR EACH ROW EXECUTE FUNCTION chatbot_knowledge_chunk_source_guard();

ALTER TABLE chatbot_workspace_activity
  DROP CONSTRAINT chatbot_workspace_activity_action_allowed,
  ADD CONSTRAINT chatbot_workspace_activity_action_allowed CHECK (action IN (
    'team.invitation.issued', 'team.invitation.revoked', 'team.invitation.accepted',
    'team.member.role_changed', 'team.member.removed', 'workspace.renamed',
    'profile.updated', 'widget.settings.updated', 'widget.prompt.updated',
    'knowledge.document.ready', 'knowledge.document.deleted',
    'knowledge.document.submitted', 'knowledge.document.published',
    'knowledge.document.rejected', 'knowledge.document.withdrawn',
    'api_key.created', 'api_key.rotated', 'api_key.revoked'
  ));

REVOKE ALL ON TABLE chatbot_knowledge_review_events FROM PUBLIC;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 13), updated_at = now()
WHERE singleton = TRUE;

COMMIT;
