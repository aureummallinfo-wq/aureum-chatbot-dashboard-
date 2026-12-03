BEGIN;

-- Persist the non-sensitive email-availability fact before delivered registration
-- payloads become eligible for redaction. New widget registrations write it
-- transactionally with their canonical conversation and seq1 outbox event.
ALTER TABLE chatbot_widget_conversations
  ADD COLUMN registration_has_email BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE chatbot_widget_conversations widget
SET registration_has_email = TRUE
FROM chatbot_crm_outbox registration
WHERE registration.aggregate_id = widget.canonical_conversation_id
  AND registration.event_type = 'lead.registered'
  AND NULLIF(BTRIM(registration.payload #>> '{payload,registration,email}'), '') IS NOT NULL;

ALTER TABLE chatbot_widget_conversations
  ADD CONSTRAINT chatbot_widget_qualification_parent_unique
  UNIQUE (id, workspace_id, canonical_conversation_id);

CREATE TABLE chatbot_lead_qualification_settings (
  workspace_id UUID PRIMARY KEY
    REFERENCES chatbot_workspaces(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  sales_ready_threshold INTEGER NOT NULL DEFAULT 75
    CHECK (sales_ready_threshold BETWEEN 60 AND 90),
  updated_by UUID NOT NULL REFERENCES chatbot_users(id) ON DELETE RESTRICT,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE chatbot_lead_qualifications (
  id UUID PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES chatbot_workspaces(id) ON DELETE RESTRICT,
  widget_conversation_id UUID NOT NULL UNIQUE
    REFERENCES chatbot_widget_conversations(id) ON DELETE RESTRICT,
  canonical_conversation_id UUID NOT NULL UNIQUE
    REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  registration_has_email BOOLEAN NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('collecting', 'completed')),
  disclosure_version TEXT NOT NULL
    CHECK (disclosure_version = 'aureum-lead-qualification-disclosure-2026-12-03.v1'),
  disclosure_accepted_at TIMESTAMPTZ NOT NULL,
  intent TEXT CHECK (intent IN (
    'residential', 'commercial', 'investment', 'site_visit', 'general'
  )),
  budget_band TEXT CHECK (budget_band IN (
    'under_10m', '10m_25m', '25m_50m', '50m_plus', 'undisclosed'
  )),
  timeline TEXT CHECK (timeline IN ('now_3m', '3_6m', '6_12m', 'exploring')),
  contact_preference TEXT CHECK (contact_preference IN ('phone', 'whatsapp', 'email')),
  preferred_language TEXT NOT NULL CHECK (preferred_language IN ('en', 'ur', 'ur-Latn')),
  sales_ready_threshold INTEGER NOT NULL CHECK (sales_ready_threshold BETWEEN 60 AND 90),
  score INTEGER CHECK (score BETWEEN 0 AND 100),
  stage TEXT CHECK (stage IN ('new', 'engaged', 'qualified', 'sales_ready')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  completed_at TIMESTAMPTZ,
  completion_event_id UUID UNIQUE
    REFERENCES chatbot_crm_outbox(event_id) ON DELETE RESTRICT
    DEFERRABLE INITIALLY DEFERRED,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (id, workspace_id),
  FOREIGN KEY (widget_conversation_id, workspace_id, canonical_conversation_id)
    REFERENCES chatbot_widget_conversations(
      id, workspace_id, canonical_conversation_id
    ) ON DELETE RESTRICT,
  CHECK (disclosure_accepted_at >= created_at),
  CHECK (updated_at >= created_at),
  CHECK (completed_at IS NULL OR completed_at >= disclosure_accepted_at),
  CHECK (
    (status = 'collecting'
      AND score IS NULL AND stage IS NULL
      AND completed_at IS NULL AND completion_event_id IS NULL)
    OR
    (status = 'completed'
      AND intent IS NOT NULL AND budget_band IS NOT NULL
      AND timeline IS NOT NULL AND contact_preference IS NOT NULL
      AND score IS NOT NULL AND stage IS NOT NULL
      AND completed_at IS NOT NULL AND completion_event_id IS NOT NULL)
  )
);

CREATE INDEX chatbot_lead_qualifications_workspace_stage_idx
  ON chatbot_lead_qualifications (workspace_id, stage, completed_at DESC)
  WHERE status = 'completed';

CREATE TABLE chatbot_lead_qualification_events (
  id UUID PRIMARY KEY,
  qualification_id UUID NOT NULL,
  workspace_id UUID NOT NULL,
  request_id UUID NOT NULL,
  request_fingerprint TEXT NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
  action TEXT NOT NULL CHECK (action IN ('accept_disclosure', 'answer')),
  question TEXT CHECK (question IN ('intent', 'budgetBand', 'timeline', 'contactPreference')),
  answer TEXT,
  preferred_language TEXT NOT NULL CHECK (preferred_language IN ('en', 'ur', 'ur-Latn')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (workspace_id, request_id),
  FOREIGN KEY (qualification_id, workspace_id)
    REFERENCES chatbot_lead_qualifications(id, workspace_id) ON DELETE RESTRICT,
  CHECK (
    (action = 'accept_disclosure' AND question IS NULL AND answer IS NULL)
    OR
    (action = 'answer' AND question IS NOT NULL AND answer IS NOT NULL)
  ),
  CHECK (
    action = 'accept_disclosure'
    OR (question = 'intent' AND answer IN (
      'residential', 'commercial', 'investment', 'site_visit', 'general'
    ))
    OR (question = 'budgetBand' AND answer IN (
      'under_10m', '10m_25m', '25m_50m', '50m_plus', 'undisclosed'
    ))
    OR (question = 'timeline' AND answer IN ('now_3m', '3_6m', '6_12m', 'exploring'))
    OR (question = 'contactPreference' AND answer IN ('phone', 'whatsapp', 'email'))
  )
);

CREATE INDEX chatbot_lead_qualification_events_history_idx
  ON chatbot_lead_qualification_events (qualification_id, revision);

CREATE OR REPLACE FUNCTION chatbot_immutable_lead_qualification_events()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'chatbot_lead_qualification_events are append-only';
END;
$$;

CREATE TRIGGER chatbot_lead_qualification_events_no_change
  BEFORE UPDATE OR DELETE ON chatbot_lead_qualification_events
  FOR EACH ROW EXECUTE FUNCTION chatbot_immutable_lead_qualification_events();
CREATE TRIGGER chatbot_lead_qualification_events_no_truncate
  BEFORE TRUNCATE ON chatbot_lead_qualification_events
  FOR EACH STATEMENT EXECUTE FUNCTION chatbot_immutable_lead_qualification_events();

CREATE OR REPLACE FUNCTION chatbot_lead_qualification_score(
  p_intent TEXT,
  p_budget_band TEXT,
  p_timeline TEXT,
  p_contact_preference TEXT
)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT LEAST(
    100,
    CASE p_intent
      WHEN 'site_visit' THEN 35
      WHEN 'residential' THEN 25
      WHEN 'commercial' THEN 25
      WHEN 'investment' THEN 25
      WHEN 'general' THEN 5
    END
    + CASE WHEN p_budget_band = 'undisclosed' THEN 0 ELSE 25 END
    + CASE p_timeline
        WHEN 'now_3m' THEN 30
        WHEN '3_6m' THEN 20
        WHEN '6_12m' THEN 10
        WHEN 'exploring' THEN 0
      END
    + CASE WHEN p_contact_preference IS NOT NULL THEN 10 ELSE 0 END
  );
$$;

CREATE OR REPLACE FUNCTION chatbot_lead_qualification_stage(
  p_score INTEGER,
  p_sales_ready_threshold INTEGER
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT CASE
    WHEN p_score < 25 THEN 'new'
    WHEN p_score < 50 THEN 'engaged'
    WHEN p_score >= p_sales_ready_threshold THEN 'sales_ready'
    ELSE 'qualified'
  END;
$$;

ALTER TABLE chatbot_lead_qualifications
  ADD CONSTRAINT chatbot_lead_qualification_score_matches_rule CHECK (
    status <> 'completed'
    OR score = chatbot_lead_qualification_score(
      intent, budget_band, timeline, contact_preference
    )
  ),
  ADD CONSTRAINT chatbot_lead_qualification_stage_matches_rule CHECK (
    status <> 'completed'
    OR stage = chatbot_lead_qualification_stage(score, sales_ready_threshold)
  );

CREATE OR REPLACE FUNCTION chatbot_guard_lead_qualification_snapshot()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'chatbot_lead_qualifications cannot be deleted or truncated';
  END IF;
  IF OLD.status = 'completed' THEN
    RAISE EXCEPTION 'completed lead qualifications are immutable';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     OR NEW.widget_conversation_id IS DISTINCT FROM OLD.widget_conversation_id
     OR NEW.canonical_conversation_id IS DISTINCT FROM OLD.canonical_conversation_id
     OR NEW.registration_has_email IS DISTINCT FROM OLD.registration_has_email
     OR NEW.disclosure_version IS DISTINCT FROM OLD.disclosure_version
     OR NEW.disclosure_accepted_at IS DISTINCT FROM OLD.disclosure_accepted_at
     OR NEW.sales_ready_threshold IS DISTINCT FROM OLD.sales_ready_threshold
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'lead qualification snapshot identity is immutable';
  END IF;
  IF (OLD.intent IS NOT NULL AND NEW.intent IS DISTINCT FROM OLD.intent)
     OR (OLD.budget_band IS NOT NULL AND NEW.budget_band IS DISTINCT FROM OLD.budget_band)
     OR (OLD.timeline IS NOT NULL AND NEW.timeline IS DISTINCT FROM OLD.timeline)
     OR (OLD.contact_preference IS NOT NULL
         AND NEW.contact_preference IS DISTINCT FROM OLD.contact_preference) THEN
    RAISE EXCEPTION 'lead qualification answers are immutable';
  END IF;
  IF NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'lead qualification revision must advance once per mutation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER chatbot_lead_qualifications_guard_update
  BEFORE UPDATE ON chatbot_lead_qualifications
  FOR EACH ROW EXECUTE FUNCTION chatbot_guard_lead_qualification_snapshot();
CREATE TRIGGER chatbot_lead_qualifications_no_delete
  BEFORE DELETE ON chatbot_lead_qualifications
  FOR EACH ROW EXECUTE FUNCTION chatbot_guard_lead_qualification_snapshot();
CREATE TRIGGER chatbot_lead_qualifications_no_truncate
  BEFORE TRUNCATE ON chatbot_lead_qualifications
  FOR EACH STATEMENT EXECUTE FUNCTION chatbot_guard_lead_qualification_snapshot();

CREATE OR REPLACE FUNCTION chatbot_apply_lead_qualification(
  p_workspace_key TEXT,
  p_widget_conversation_id UUID,
  p_session_token_hash TEXT,
  p_request_id UUID,
  p_request_fingerprint TEXT,
  p_action TEXT,
  p_disclosure_version TEXT,
  p_question TEXT,
  p_answer TEXT,
  p_preferred_language TEXT,
  p_completion_event_id UUID,
  p_outbox_id UUID,
  p_now TIMESTAMPTZ
)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
  v_session RECORD;
  v_existing RECORD;
  v_qualification chatbot_lead_qualifications%ROWTYPE;
  v_has_qualification BOOLEAN;
  v_enabled BOOLEAN;
  v_threshold INTEGER;
  v_score INTEGER;
  v_stage TEXT;
  v_registration_status TEXT;
  v_outbox_status TEXT;
BEGIN
  SELECT widget.workspace_id, widget.id AS widget_conversation_id,
         canonical.id AS canonical_conversation_id,
         widget.registration_has_email
  INTO v_session
  FROM chatbot_widget_conversations widget
  JOIN chatbot_workspaces workspace ON workspace.id = widget.workspace_id
  JOIN chatbot_conversations canonical ON canonical.id = widget.canonical_conversation_id
  WHERE widget.id = p_widget_conversation_id
    AND workspace.public_key = p_workspace_key
    AND canonical.session_token_hash = p_session_token_hash
    AND canonical.status = 'active'
    AND canonical.expires_at > p_now
  FOR UPDATE OF widget, canonical;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'qualification_session_invalid';
  END IF;

  -- Resolve exact replays before mutable feature/dependency checks. A lost
  -- successful response stays replayable if an administrator disables the
  -- feature before the client retries.
  SELECT event.qualification_id, event.request_fingerprint,
         qualification.widget_conversation_id
  INTO v_existing
  FROM chatbot_lead_qualification_events event
  JOIN chatbot_lead_qualifications qualification
    ON qualification.id = event.qualification_id
  WHERE event.workspace_id = v_session.workspace_id
    AND event.request_id = p_request_id;

  IF FOUND THEN
    IF v_existing.request_fingerprint <> p_request_fingerprint
       OR v_existing.widget_conversation_id <> p_widget_conversation_id THEN
      RAISE EXCEPTION 'qualification_conflict';
    END IF;
    RETURN v_existing.qualification_id;
  END IF;

  SELECT COALESCE(
           (SELECT enabled FROM chatbot_lead_qualification_settings
            WHERE workspace_id = v_session.workspace_id),
           FALSE
         ),
         COALESCE(
           (SELECT sales_ready_threshold FROM chatbot_lead_qualification_settings
            WHERE workspace_id = v_session.workspace_id),
           75
         )
  INTO v_enabled, v_threshold;

  IF NOT v_enabled THEN
    RAISE EXCEPTION 'qualification_disabled';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM chatbot_crm_outbox registration
    WHERE registration.aggregate_id = v_session.canonical_conversation_id
      AND registration.event_type = 'lead.registered'
  ) THEN
    RAISE EXCEPTION 'qualification_registration_missing';
  END IF;

  IF p_preferred_language NOT IN ('en', 'ur', 'ur-Latn') THEN
    RAISE EXCEPTION 'qualification_conflict';
  END IF;

  SELECT *
  INTO v_qualification
  FROM chatbot_lead_qualifications
  WHERE workspace_id = v_session.workspace_id
    AND widget_conversation_id = p_widget_conversation_id
  FOR UPDATE;
  v_has_qualification := FOUND;

  IF p_action = 'accept_disclosure' THEN
    IF v_has_qualification
       OR p_disclosure_version IS DISTINCT FROM
          'aureum-lead-qualification-disclosure-2026-12-03.v1'
       OR p_question IS NOT NULL OR p_answer IS NOT NULL THEN
      RAISE EXCEPTION 'qualification_conflict';
    END IF;

    INSERT INTO chatbot_lead_qualifications (
      id, workspace_id, widget_conversation_id, canonical_conversation_id,
      registration_has_email, status, disclosure_version,
      disclosure_accepted_at, preferred_language,
      sales_ready_threshold, revision, created_at, updated_at
    )
    VALUES (
      gen_random_uuid(), v_session.workspace_id, p_widget_conversation_id,
      v_session.canonical_conversation_id, v_session.registration_has_email,
      'collecting',
      'aureum-lead-qualification-disclosure-2026-12-03.v1', p_now,
      p_preferred_language, v_threshold, 1, p_now, p_now
    )
    RETURNING * INTO v_qualification;
  ELSIF p_action = 'answer' THEN
    IF p_disclosure_version IS NOT NULL OR NOT v_has_qualification THEN
      RAISE EXCEPTION 'qualification_wrong_step';
    END IF;
    IF v_qualification.status = 'completed' THEN
      RAISE EXCEPTION 'qualification_completed';
    END IF;

    IF p_question = 'intent'
       AND v_qualification.intent IS NULL
       AND p_answer IN ('residential', 'commercial', 'investment', 'site_visit', 'general') THEN
      UPDATE chatbot_lead_qualifications
      SET intent = p_answer, preferred_language = p_preferred_language,
          revision = revision + 1, updated_at = p_now
      WHERE id = v_qualification.id;
    ELSIF p_question = 'budgetBand'
       AND v_qualification.intent IS NOT NULL
       AND v_qualification.budget_band IS NULL
       AND p_answer IN ('under_10m', '10m_25m', '25m_50m', '50m_plus', 'undisclosed') THEN
      UPDATE chatbot_lead_qualifications
      SET budget_band = p_answer, preferred_language = p_preferred_language,
          revision = revision + 1, updated_at = p_now
      WHERE id = v_qualification.id;
    ELSIF p_question = 'timeline'
       AND v_qualification.budget_band IS NOT NULL
       AND v_qualification.timeline IS NULL
       AND p_answer IN ('now_3m', '3_6m', '6_12m', 'exploring') THEN
      UPDATE chatbot_lead_qualifications
      SET timeline = p_answer, preferred_language = p_preferred_language,
          revision = revision + 1, updated_at = p_now
      WHERE id = v_qualification.id;
    ELSIF p_question = 'contactPreference'
       AND v_qualification.timeline IS NOT NULL
       AND v_qualification.contact_preference IS NULL
       AND p_answer IN ('phone', 'whatsapp', 'email') THEN
      IF p_answer = 'email' AND NOT v_qualification.registration_has_email THEN
        RAISE EXCEPTION 'qualification_email_unavailable';
      END IF;
      UPDATE chatbot_lead_qualifications
      SET contact_preference = p_answer, preferred_language = p_preferred_language,
          revision = revision + 1, updated_at = p_now
      WHERE id = v_qualification.id;
    ELSE
      RAISE EXCEPTION 'qualification_wrong_step';
    END IF;

    SELECT *
    INTO v_qualification
    FROM chatbot_lead_qualifications
    WHERE id = v_qualification.id;

    IF v_qualification.intent IS NOT NULL
       AND v_qualification.budget_band IS NOT NULL
       AND v_qualification.timeline IS NOT NULL
       AND v_qualification.contact_preference IS NOT NULL THEN
      v_score := chatbot_lead_qualification_score(
        v_qualification.intent,
        v_qualification.budget_band,
        v_qualification.timeline,
        v_qualification.contact_preference
      );
      v_stage := chatbot_lead_qualification_stage(
        v_score, v_qualification.sales_ready_threshold
      );

      UPDATE chatbot_lead_qualifications
      SET status = 'completed', score = v_score, stage = v_stage,
          completed_at = p_now, completion_event_id = p_completion_event_id,
          revision = revision + 1, updated_at = p_now
      WHERE id = v_qualification.id
      RETURNING * INTO v_qualification;

      SELECT status
      INTO v_registration_status
      FROM chatbot_crm_outbox
      WHERE aggregate_id = v_session.canonical_conversation_id
        AND event_type = 'lead.registered'
      ORDER BY created_at ASC
      LIMIT 1;
      IF v_registration_status IS NULL THEN
        RAISE EXCEPTION 'qualification_registration_missing';
      END IF;
      v_outbox_status := CASE
        WHEN v_registration_status = 'dead' THEN 'dead'
        ELSE 'pending'
      END;

      INSERT INTO chatbot_crm_outbox (
        id, event_id, aggregate_type, aggregate_id, event_type,
        idempotency_key, payload, status, attempts, next_attempt_at,
        last_error_code, created_at, updated_at
      )
      VALUES (
        p_outbox_id, p_completion_event_id, 'conversation',
        v_session.canonical_conversation_id, 'lead.qualified',
        'website:lead-qualified:' || v_session.canonical_conversation_id::text,
        jsonb_build_object(
          'contractVersion', 'aureum-platform-contract-2026-11-26.v1',
          'eventId', p_completion_event_id,
          'eventType', 'lead.qualified',
          'occurredAt', p_now,
          'correlationId', v_session.canonical_conversation_id,
          'conversationId', v_session.canonical_conversation_id,
          'channel', 'website',
          'sequence', 2,
          'idempotencyKey',
            'website:lead-qualified:' || v_session.canonical_conversation_id::text,
          'payload', jsonb_build_object(
            'chatbotWorkspaceId', v_session.workspace_id,
            'qualificationVersion', 'aureum-lead-qualification-2026-12-03.v1',
            'ruleVersion', 'aureum-lead-score-2026-12-03.v1',
            'completedAt', p_now,
            'salesReadyThreshold', v_qualification.sales_ready_threshold,
            'score', v_score,
            'stage', v_stage,
            'disclosure', jsonb_build_object(
              'version', v_qualification.disclosure_version,
              'acceptedAt', v_qualification.disclosure_accepted_at
            ),
            'profile', jsonb_build_object(
              'intent', v_qualification.intent,
              'budgetBand', v_qualification.budget_band,
              'timeline', v_qualification.timeline,
              'contactPreference', v_qualification.contact_preference,
              'preferredLanguage', v_qualification.preferred_language
            )
          )
        ),
        v_outbox_status, 0, p_now,
        CASE WHEN v_outbox_status = 'dead' THEN 'crm_registration_dead' END,
        p_now, p_now
      );
    END IF;
  ELSE
    RAISE EXCEPTION 'qualification_conflict';
  END IF;

  INSERT INTO chatbot_lead_qualification_events (
    id, qualification_id, workspace_id, request_id, request_fingerprint,
    action, question, answer, preferred_language, revision, created_at
  )
  VALUES (
    gen_random_uuid(), v_qualification.id, v_session.workspace_id,
    p_request_id, p_request_fingerprint, p_action, p_question, p_answer,
    p_preferred_language, v_qualification.revision, p_now
  );

  RETURN v_qualification.id;
END;
$$;

CREATE OR REPLACE FUNCTION chatbot_claim_crm_outbox(
  p_worker_id TEXT,
  p_limit INTEGER,
  p_now TIMESTAMPTZ,
  p_stale_before TIMESTAMPTZ
)
RETURNS SETOF chatbot_crm_outbox
LANGUAGE sql
AS $$
  WITH dead_dependencies AS (
    UPDATE chatbot_crm_outbox qualification
    SET status = 'dead',
        last_error_code = CASE
          WHEN EXISTS (
            SELECT 1
            FROM chatbot_crm_outbox registration
            WHERE registration.aggregate_id = qualification.aggregate_id
              AND registration.event_type = 'lead.registered'
          ) THEN 'crm_registration_dead'
          ELSE 'crm_registration_missing'
        END,
        locked_at = NULL,
        locked_by = NULL,
        updated_at = p_now
    WHERE qualification.event_type = 'lead.qualified'
      AND qualification.status = 'pending'
      AND (
        NOT EXISTS (
          SELECT 1
          FROM chatbot_crm_outbox registration
          WHERE registration.aggregate_id = qualification.aggregate_id
            AND registration.event_type = 'lead.registered'
        )
        OR EXISTS (
          SELECT 1
          FROM chatbot_crm_outbox registration
          WHERE registration.aggregate_id = qualification.aggregate_id
            AND registration.event_type = 'lead.registered'
            AND registration.status = 'dead'
        )
      )
    RETURNING qualification.id
  ), candidates AS (
    SELECT outbox.id
    FROM chatbot_crm_outbox outbox
    WHERE (
      (outbox.status = 'pending' AND outbox.next_attempt_at <= p_now)
      OR (outbox.status = 'processing' AND outbox.locked_at <= p_stale_before)
    )
      AND (
        outbox.event_type <> 'lead.qualified'
        OR EXISTS (
          SELECT 1
          FROM chatbot_crm_outbox registration
          WHERE registration.aggregate_id = outbox.aggregate_id
            AND registration.event_type = 'lead.registered'
            AND registration.status = 'succeeded'
        )
      )
    ORDER BY outbox.next_attempt_at ASC, outbox.created_at ASC
    FOR UPDATE OF outbox SKIP LOCKED
    LIMIT LEAST(GREATEST(p_limit, 1), 50)
  )
  UPDATE chatbot_crm_outbox outbox
  SET status = 'processing',
      attempts = CASE
        WHEN outbox.status = 'pending' THEN outbox.attempts + 1
        ELSE outbox.attempts
      END,
      locked_at = p_now,
      locked_by = p_worker_id,
      updated_at = p_now
  FROM candidates
  WHERE outbox.id = candidates.id
  RETURNING outbox.*;
$$;

CREATE OR REPLACE FUNCTION chatbot_redact_succeeded_crm_outbox(
  p_before TIMESTAMPTZ,
  p_now TIMESTAMPTZ,
  p_limit INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  WITH candidates AS (
    SELECT id
    FROM chatbot_crm_outbox
    WHERE status = 'succeeded'
      AND delivered_at <= p_before
      AND COALESCE(payload ->> 'redacted', 'false') <> 'true'
    ORDER BY delivered_at ASC, id ASC
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(p_limit, 1), 500)
  ), redacted AS (
    UPDATE chatbot_crm_outbox outbox
    SET payload = jsonb_build_object(
          'redacted', TRUE,
          'eventId', outbox.event_id,
          'eventType', outbox.event_type,
          'redactedAt', p_now
        ),
        updated_at = p_now
    FROM candidates
    WHERE outbox.id = candidates.id
    RETURNING outbox.id
  )
  SELECT COUNT(*)::INTEGER INTO v_count FROM redacted;
  RETURN v_count;
END;
$$;

ALTER TABLE chatbot_workspace_activity
  DROP CONSTRAINT chatbot_workspace_activity_action_allowed,
  DROP CONSTRAINT chatbot_workspace_activity_action_resource_match,
  ADD CONSTRAINT chatbot_workspace_activity_action_allowed CHECK (action IN (
    'team.invitation.issued', 'team.invitation.revoked', 'team.invitation.accepted',
    'team.member.role_changed', 'team.member.removed', 'workspace.renamed',
    'profile.updated', 'widget.settings.updated', 'widget.prompt.updated',
    'knowledge.document.ready', 'knowledge.document.deleted',
    'knowledge.document.submitted', 'knowledge.document.published',
    'knowledge.document.rejected', 'knowledge.document.withdrawn',
    'api_key.created', 'api_key.rotated', 'api_key.revoked',
    'lead_qualification.settings.updated'
  )),
  ADD CONSTRAINT chatbot_workspace_activity_action_resource_match CHECK (
    (action LIKE 'team.invitation.%' AND resource_type = 'invitation') OR
    (action LIKE 'team.member.%' AND resource_type = 'member') OR
    (action IN ('workspace.renamed', 'lead_qualification.settings.updated')
      AND resource_type = 'workspace') OR
    (action = 'profile.updated' AND resource_type = 'profile') OR
    (action LIKE 'widget.%' AND resource_type = 'widget') OR
    (action LIKE 'knowledge.document.%' AND resource_type = 'knowledge_document') OR
    (action LIKE 'api_key.%' AND resource_type = 'workspace_token')
  );

REVOKE ALL ON TABLE
  chatbot_lead_qualification_settings,
  chatbot_lead_qualifications,
  chatbot_lead_qualification_events
FROM PUBLIC;
REVOKE ALL ON FUNCTION
  chatbot_apply_lead_qualification(
    TEXT, UUID, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
    UUID, UUID, TIMESTAMPTZ
  ),
  chatbot_lead_qualification_score(TEXT, TEXT, TEXT, TEXT),
  chatbot_lead_qualification_stage(INTEGER, INTEGER),
  chatbot_redact_succeeded_crm_outbox(TIMESTAMPTZ, TIMESTAMPTZ, INTEGER)
FROM PUBLIC;

UPDATE chatbot_platform_identity
SET schema_version = GREATEST(schema_version, 14), updated_at = now()
WHERE singleton = TRUE;

COMMIT;
