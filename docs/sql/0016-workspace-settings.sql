-- 0016: Add workspace settings columns
-- Run as neondb_owner against aureum_chatbot

BEGIN;

ALTER TABLE chatbot_workspaces
  ADD COLUMN IF NOT EXISTS logo_url TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC';

COMMIT;

