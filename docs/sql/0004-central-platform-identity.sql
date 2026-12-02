BEGIN;

CREATE TABLE IF NOT EXISTS chatbot_platform_identity (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton = TRUE),
  platform_id TEXT NOT NULL CHECK (platform_id = 'aureum-chatbot-central'),
  database_instance_id UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  database_purpose TEXT NOT NULL CHECK (database_purpose = 'chatbot'),
  environment TEXT NOT NULL DEFAULT 'unconfigured'
    CHECK (environment IN ('unconfigured', 'development', 'staging', 'production')),
  schema_version INTEGER NOT NULL CHECK (schema_version >= 4),
  database_name TEXT NOT NULL CHECK (char_length(database_name) BETWEEN 3 AND 63),
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

INSERT INTO chatbot_platform_identity (
  singleton,
  platform_id,
  database_purpose,
  environment,
  schema_version,
  database_name,
  created_at,
  updated_at
)
VALUES (
  TRUE,
  'aureum-chatbot-central',
  'chatbot',
  'unconfigured',
  4,
  current_database(),
  NOW(),
  NOW()
)
ON CONFLICT (singleton) DO UPDATE
SET schema_version = GREATEST(chatbot_platform_identity.schema_version, EXCLUDED.schema_version),
    updated_at = NOW();

COMMIT;
