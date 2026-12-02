BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_conversations (
  id UUID PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('website', 'whatsapp', 'messenger', 'instagram')),
  session_token_hash CHAR(64) NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'closed')),
  next_sequence BIGINT NOT NULL DEFAULT 1 CHECK (next_sequence > 0),
  created_at TIMESTAMPTZ NOT NULL,
  last_activity_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ,
  CHECK ((status = 'closed' AND closed_at IS NOT NULL) OR status <> 'closed')
);

CREATE TABLE IF NOT EXISTS chatbot_messages (
  id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  sequence BIGINT NOT NULL CHECK (sequence > 0),
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 4000),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (conversation_id, sequence)
);

CREATE INDEX IF NOT EXISTS chatbot_messages_conversation_sequence_idx
  ON chatbot_messages (conversation_id, sequence);

CREATE TABLE IF NOT EXISTS chatbot_turns (
  turn_id UUID PRIMARY KEY,
  conversation_id UUID NOT NULL REFERENCES chatbot_conversations(id) ON DELETE RESTRICT,
  state TEXT NOT NULL CHECK (state IN ('processing', 'completed')),
  user_message_id UUID NOT NULL UNIQUE REFERENCES chatbot_messages(id) ON DELETE RESTRICT,
  assistant_message_id UUID UNIQUE REFERENCES chatbot_messages(id) ON DELETE RESTRICT,
  claimed_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  CHECK ((state = 'completed' AND assistant_message_id IS NOT NULL AND completed_at IS NOT NULL)
    OR state = 'processing')
);

CREATE INDEX IF NOT EXISTS chatbot_turns_conversation_idx
  ON chatbot_turns (conversation_id, claimed_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS chatbot_turns_one_processing_per_conversation_idx
  ON chatbot_turns (conversation_id)
  WHERE state = 'processing';

CREATE OR REPLACE FUNCTION chatbot_begin_turn(
  p_conversation_id UUID,
  p_session_token_hash TEXT,
  p_turn_id UUID,
  p_user_message_id UUID,
  p_user_content TEXT,
  p_now TIMESTAMPTZ,
  p_stale_before TIMESTAMPTZ
)
RETURNS TABLE (
  turn_state TEXT,
  channel TEXT,
  user_sequence BIGINT,
  assistant_sequence BIGINT,
  assistant_metadata JSONB
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_conversation chatbot_conversations%ROWTYPE;
  v_turn chatbot_turns%ROWTYPE;
  v_user_sequence BIGINT;
  v_assistant_sequence BIGINT;
  v_assistant_metadata JSONB;
BEGIN
  SELECT * INTO v_conversation
  FROM chatbot_conversations
  WHERE id = p_conversation_id
  FOR UPDATE;

  IF NOT FOUND OR v_conversation.session_token_hash <> p_session_token_hash THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::TEXT, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  IF v_conversation.status = 'closed' THEN
    RETURN QUERY SELECT 'closed'::TEXT, v_conversation.channel, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  IF v_conversation.status = 'expired' OR v_conversation.expires_at <= p_now THEN
    UPDATE chatbot_conversations
    SET status = 'expired', last_activity_at = GREATEST(last_activity_at, p_now)
    WHERE id = p_conversation_id;
    RETURN QUERY SELECT 'expired'::TEXT, v_conversation.channel, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  SELECT * INTO v_turn
  FROM chatbot_turns
  WHERE turn_id = p_turn_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_turn.conversation_id <> p_conversation_id THEN
      RETURN QUERY SELECT 'not_found'::TEXT, NULL::TEXT, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
      RETURN;
    END IF;

    SELECT sequence INTO v_user_sequence
    FROM chatbot_messages
    WHERE id = v_turn.user_message_id;

    IF v_turn.state = 'completed' THEN
      SELECT sequence, metadata INTO v_assistant_sequence, v_assistant_metadata
      FROM chatbot_messages
      WHERE id = v_turn.assistant_message_id;
      RETURN QUERY SELECT 'completed'::TEXT, v_conversation.channel, v_user_sequence, v_assistant_sequence, v_assistant_metadata;
      RETURN;
    END IF;

    IF v_turn.claimed_at > p_stale_before THEN
      RETURN QUERY SELECT 'processing'::TEXT, v_conversation.channel, v_user_sequence, NULL::BIGINT, NULL::JSONB;
      RETURN;
    END IF;

    UPDATE chatbot_turns SET claimed_at = p_now WHERE turn_id = p_turn_id;
    UPDATE chatbot_conversations
    SET last_activity_at = p_now, expires_at = p_now + INTERVAL '30 minutes'
    WHERE id = p_conversation_id;
    RETURN QUERY SELECT 'claimed'::TEXT, v_conversation.channel, v_user_sequence, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM chatbot_turns
    WHERE conversation_id = p_conversation_id AND state = 'processing'
  ) THEN
    RETURN QUERY SELECT 'busy'::TEXT, v_conversation.channel, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  v_user_sequence := v_conversation.next_sequence;

  INSERT INTO chatbot_messages (id, conversation_id, sequence, role, content, metadata, created_at)
  VALUES (p_user_message_id, p_conversation_id, v_user_sequence, 'user', p_user_content, '{}'::jsonb, p_now);

  INSERT INTO chatbot_turns (turn_id, conversation_id, state, user_message_id, claimed_at)
  VALUES (p_turn_id, p_conversation_id, 'processing', p_user_message_id, p_now);

  UPDATE chatbot_conversations
  SET next_sequence = next_sequence + 1,
      last_activity_at = p_now,
      expires_at = p_now + INTERVAL '30 minutes'
  WHERE id = p_conversation_id;

  RETURN QUERY SELECT 'claimed'::TEXT, v_conversation.channel, v_user_sequence, NULL::BIGINT, NULL::JSONB;
END;
$$;

CREATE OR REPLACE FUNCTION chatbot_complete_turn(
  p_conversation_id UUID,
  p_session_token_hash TEXT,
  p_turn_id UUID,
  p_assistant_message_id UUID,
  p_assistant_content TEXT,
  p_assistant_metadata JSONB,
  p_now TIMESTAMPTZ
)
RETURNS TABLE (
  turn_state TEXT,
  user_sequence BIGINT,
  assistant_sequence BIGINT,
  assistant_metadata JSONB
)
LANGUAGE plpgsql
AS $$
DECLARE
  v_conversation chatbot_conversations%ROWTYPE;
  v_turn chatbot_turns%ROWTYPE;
  v_user_sequence BIGINT;
  v_assistant_sequence BIGINT;
  v_assistant_metadata JSONB;
BEGIN
  SELECT * INTO v_conversation
  FROM chatbot_conversations
  WHERE id = p_conversation_id
  FOR UPDATE;

  IF NOT FOUND OR v_conversation.session_token_hash <> p_session_token_hash THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  SELECT * INTO v_turn
  FROM chatbot_turns
  WHERE turn_id = p_turn_id AND conversation_id = p_conversation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::BIGINT, NULL::BIGINT, NULL::JSONB;
    RETURN;
  END IF;

  SELECT sequence INTO v_user_sequence
  FROM chatbot_messages
  WHERE id = v_turn.user_message_id;

  IF v_turn.state = 'completed' THEN
    SELECT sequence, metadata INTO v_assistant_sequence, v_assistant_metadata
    FROM chatbot_messages
    WHERE id = v_turn.assistant_message_id;
    RETURN QUERY SELECT 'completed'::TEXT, v_user_sequence, v_assistant_sequence, v_assistant_metadata;
    RETURN;
  END IF;

  v_assistant_sequence := v_conversation.next_sequence;

  INSERT INTO chatbot_messages (id, conversation_id, sequence, role, content, metadata, created_at)
  VALUES (
    p_assistant_message_id,
    p_conversation_id,
    v_assistant_sequence,
    'assistant',
    p_assistant_content,
    p_assistant_metadata,
    p_now
  );

  UPDATE chatbot_turns
  SET state = 'completed',
      assistant_message_id = p_assistant_message_id,
      completed_at = p_now
  WHERE turn_id = p_turn_id;

  UPDATE chatbot_conversations
  SET next_sequence = next_sequence + 1,
      last_activity_at = p_now,
      expires_at = p_now + INTERVAL '30 minutes'
  WHERE id = p_conversation_id;

  RETURN QUERY SELECT 'completed'::TEXT, v_user_sequence, v_assistant_sequence, p_assistant_metadata;
END;
$$;

COMMIT;
