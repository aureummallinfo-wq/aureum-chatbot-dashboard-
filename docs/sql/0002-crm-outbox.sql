BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_crm_outbox (
  id UUID PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE,
  aggregate_type TEXT NOT NULL CHECK (aggregate_type = 'conversation'),
  aggregate_id UUID NOT NULL REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'succeeded', 'dead')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL,
  locked_at TIMESTAMPTZ,
  locked_by TEXT,
  last_error_code TEXT,
  last_http_status INTEGER,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  delivered_at TIMESTAMPTZ,
  CHECK ((status = 'processing' AND locked_at IS NOT NULL AND locked_by IS NOT NULL)
    OR status <> 'processing')
);

CREATE INDEX IF NOT EXISTS chatbot_crm_outbox_due_idx
  ON chatbot_crm_outbox (next_attempt_at, created_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS chatbot_crm_outbox_processing_idx
  ON chatbot_crm_outbox (locked_at)
  WHERE status = 'processing';

CREATE INDEX IF NOT EXISTS chatbot_crm_outbox_aggregate_idx
  ON chatbot_crm_outbox (aggregate_id, created_at);

CREATE TABLE IF NOT EXISTS chatbot_crm_delivery_attempts (
  id UUID PRIMARY KEY,
  outbox_id UUID NOT NULL REFERENCES chatbot_crm_outbox(id) ON DELETE RESTRICT,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'retry_scheduled', 'dead')),
  http_status INTEGER,
  error_code TEXT,
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  started_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL,
  UNIQUE (outbox_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS chatbot_crm_delivery_attempts_outbox_idx
  ON chatbot_crm_delivery_attempts (outbox_id, attempt_number);

CREATE OR REPLACE FUNCTION chatbot_claim_crm_outbox(
  p_worker_id TEXT,
  p_limit INTEGER,
  p_now TIMESTAMPTZ,
  p_stale_before TIMESTAMPTZ
)
RETURNS SETOF chatbot_crm_outbox
LANGUAGE sql
AS $$
  WITH candidates AS (
    SELECT id
    FROM chatbot_crm_outbox
    WHERE (status = 'pending' AND next_attempt_at <= p_now)
       OR (status = 'processing' AND locked_at <= p_stale_before)
    ORDER BY next_attempt_at ASC, created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(p_limit, 1), 50)
  )
  UPDATE chatbot_crm_outbox AS outbox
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

COMMIT;
