BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_operational_events (
  id UUID PRIMARY KEY,
  operation TEXT NOT NULL CHECK (operation IN (
    'chat.answer',
    'conversation.create',
    'conversation.turn',
    'conversation.transcript',
    'conversation.close',
    'crm.outbox.drain'
  )),
  method TEXT NOT NULL CHECK (method IN ('GET', 'POST', 'DELETE')),
  status_code INTEGER NOT NULL CHECK (status_code BETWEEN 100 AND 599),
  duration_ms INTEGER NOT NULL CHECK (duration_ms BETWEEN 0 AND 300000),
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'client_error', 'server_error')),
  occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS chatbot_operational_events_window_idx
  ON chatbot_operational_events (occurred_at DESC, operation);

CREATE INDEX IF NOT EXISTS chatbot_operational_events_failures_idx
  ON chatbot_operational_events (occurred_at DESC, outcome)
  WHERE outcome = 'server_error';

CREATE TABLE IF NOT EXISTS chatbot_incidents (
  id UUID PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE CHECK (char_length(fingerprint) BETWEEN 3 AND 160),
  source TEXT NOT NULL CHECK (source IN ('monitor', 'manual')),
  severity TEXT NOT NULL CHECK (severity IN ('p1', 'p2', 'p3', 'p4')),
  status TEXT NOT NULL CHECK (status IN ('open', 'acknowledged', 'resolved')),
  summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 5 AND 240),
  details JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(details) = 'array'),
  occurrences INTEGER NOT NULL DEFAULT 1 CHECK (occurrences > 0),
  owner TEXT CHECK (owner IS NULL OR char_length(owner) BETWEEN 2 AND 120),
  resolution TEXT CHECK (resolution IS NULL OR char_length(resolution) BETWEEN 3 AND 1000),
  first_detected_at TIMESTAMPTZ NOT NULL,
  last_detected_at TIMESTAMPTZ NOT NULL,
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  CHECK (last_detected_at >= first_detected_at),
  CHECK ((status = 'acknowledged' AND acknowledged_at IS NOT NULL AND owner IS NOT NULL)
    OR status <> 'acknowledged'),
  CHECK ((status = 'resolved' AND resolved_at IS NOT NULL AND resolution IS NOT NULL AND owner IS NOT NULL)
    OR status <> 'resolved')
);

CREATE INDEX IF NOT EXISTS chatbot_incidents_active_idx
  ON chatbot_incidents (severity, last_detected_at DESC)
  WHERE status IN ('open', 'acknowledged');

CREATE TABLE IF NOT EXISTS chatbot_incident_events (
  id UUID PRIMARY KEY,
  incident_id UUID NOT NULL REFERENCES chatbot_incidents(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('detected', 'acknowledged', 'resolved')),
  actor TEXT NOT NULL CHECK (char_length(actor) BETWEEN 2 AND 120),
  note TEXT NOT NULL CHECK (char_length(note) BETWEEN 3 AND 1000),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS chatbot_incident_events_incident_idx
  ON chatbot_incident_events (incident_id, created_at ASC);

COMMIT;
