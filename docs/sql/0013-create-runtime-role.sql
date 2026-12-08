-- Creates an idempotent, DML-only chatbot_runtime role on Neon.
-- Apply after 0012 as neondb_owner. Set or reset the role password in the
-- Neon Console before using its connection string at runtime.
--
-- After creating the role, update CHATBOT_DATABASE_URL in Vercel to use
-- chatbot_runtime instead of neondb_owner.

BEGIN;

-- Step 1: Create the login role without failing when the migration is rerun.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chatbot_runtime') THEN
    CREATE ROLE chatbot_runtime WITH LOGIN;
  END IF;
END;
$$;

ALTER ROLE chatbot_runtime WITH
  LOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOINHERIT
  NOREPLICATION
  NOBYPASSRLS;

-- Step 2: Reset direct privileges, then grant only database connectivity and
-- schema usage. The database name is resolved at execution time for previews,
-- branches, and production databases.
DO $$
BEGIN
  EXECUTE format(
    'REVOKE ALL PRIVILEGES ON DATABASE %I FROM chatbot_runtime',
    current_database()
  );
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO chatbot_runtime',
    current_database()
  );
END;
$$;

REVOKE ALL PRIVILEGES ON SCHEMA public FROM chatbot_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO chatbot_runtime;

REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM chatbot_runtime;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM chatbot_runtime;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public FROM chatbot_runtime;

-- Step 3: Grant DML on all application tables
-- Conversations and messaging
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_conversations,
  chatbot_messages,
  chatbot_turns,
  chatbot_crm_outbox,
  chatbot_crm_delivery_attempts,
  chatbot_incidents,
  chatbot_incident_events
TO chatbot_runtime;

-- Admin (read-only)
GRANT SELECT ON TABLE
  chatbot_admin_principals,
  chatbot_admin_api_keys
TO chatbot_runtime;

-- Studio governance
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_studio_documents,
  chatbot_studio_releases,
  chatbot_studio_integrations
TO chatbot_runtime;

GRANT SELECT, INSERT ON TABLE
  chatbot_studio_document_revisions,
  chatbot_studio_release_approvals,
  chatbot_studio_audit_log
TO chatbot_runtime;

-- Agents
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_agents,
  chatbot_agent_versions,
  chatbot_agent_deployments
TO chatbot_runtime;

GRANT SELECT, INSERT ON TABLE
  chatbot_agent_version_approvals,
  chatbot_agent_deployment_history
TO chatbot_runtime;

-- Flows
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_flows,
  chatbot_flow_versions
TO chatbot_runtime;

GRANT SELECT, INSERT ON TABLE
  chatbot_flow_version_approvals
TO chatbot_runtime;

-- Operations
GRANT SELECT, INSERT, DELETE ON TABLE
  chatbot_operational_events
TO chatbot_runtime;

GRANT SELECT ON TABLE
  chatbot_platform_identity
TO chatbot_runtime;

-- Authentication (0008)
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_workspaces,
  chatbot_users,
  chatbot_workspace_members
TO chatbot_runtime;

-- Widget tables (0008)
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_widget_conversations,
  chatbot_widget_messages,
  chatbot_widget_turn_admissions
TO chatbot_runtime;

-- Knowledge tables (0008)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  chatbot_knowledge_documents,
  chatbot_knowledge_chunks
TO chatbot_runtime;

-- Workspace teams (0009)
GRANT DELETE ON TABLE chatbot_workspace_members TO chatbot_runtime;
GRANT SELECT, INSERT, UPDATE ON TABLE chatbot_workspace_invitations TO chatbot_runtime;

-- Workspace activity (0010)
GRANT SELECT, INSERT ON TABLE chatbot_workspace_activity TO chatbot_runtime;

-- Workspace API tokens (0011)
GRANT SELECT, INSERT, UPDATE ON TABLE chatbot_workspace_tokens TO chatbot_runtime;


-- Stored procedures
GRANT EXECUTE ON FUNCTION
  chatbot_begin_turn(UUID, TEXT, UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ),
  chatbot_complete_turn(UUID, TEXT, UUID, UUID, TEXT, JSONB, TIMESTAMPTZ),
  chatbot_claim_crm_outbox(TEXT, INTEGER, TIMESTAMPTZ, TIMESTAMPTZ)
TO chatbot_runtime;

COMMIT;

