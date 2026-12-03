-- Run with psql as the migration owner after creating a LOGIN role named by
-- chatbot_runtime_role. This file grants application DML only; it never creates
-- a role, sets a password, changes table ownership, or grants DDL privileges.
--
-- Example:
-- psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 `
--   -v chatbot_runtime_role=chatbot_runtime `
--   -f docs/sql/runtime-role-template.sql

\if :{?chatbot_runtime_role}
\else
  \echo 'chatbot_runtime_role is required'
  \quit
\endif

BEGIN;

GRANT CONNECT ON DATABASE :"DBNAME" TO :"chatbot_runtime_role";
GRANT USAGE ON SCHEMA public TO :"chatbot_runtime_role";

GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_conversations,
  chatbot_messages,
  chatbot_turns,
  chatbot_crm_outbox,
  chatbot_crm_delivery_attempts,
  chatbot_incidents,
  chatbot_incident_events
TO :"chatbot_runtime_role";

GRANT SELECT ON TABLE
  chatbot_admin_principals,
  chatbot_admin_api_keys
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_studio_documents,
  chatbot_studio_releases,
  chatbot_studio_integrations
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_agents,
  chatbot_agent_versions,
  chatbot_agent_deployments
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT ON TABLE
  chatbot_agent_version_approvals,
  chatbot_agent_deployment_history
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_flows,
  chatbot_flow_versions
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT ON TABLE
  chatbot_flow_version_approvals
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT ON TABLE
  chatbot_studio_document_revisions,
  chatbot_studio_release_approvals,
  chatbot_studio_audit_log
TO :"chatbot_runtime_role";

GRANT SELECT, INSERT, DELETE ON TABLE
  chatbot_operational_events
TO :"chatbot_runtime_role";

GRANT SELECT ON TABLE
  chatbot_platform_identity
TO :"chatbot_runtime_role";

-- Authentication tables (0008)
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_workspaces,
  chatbot_users,
  chatbot_workspace_members
TO :"chatbot_runtime_role";

-- Workspace Team and Access (0009)
GRANT DELETE ON TABLE chatbot_workspace_members TO :"chatbot_runtime_role";
GRANT SELECT, INSERT, UPDATE ON TABLE chatbot_workspace_invitations TO :"chatbot_runtime_role";

-- Workspace Activity and Audit (0010). Existing history is immutable.
REVOKE ALL ON TABLE chatbot_workspace_activity FROM PUBLIC;
REVOKE ALL ON TABLE chatbot_workspace_activity FROM :"chatbot_runtime_role";
GRANT SELECT, INSERT ON TABLE chatbot_workspace_activity TO :"chatbot_runtime_role";

-- Workspace API tokens (0011). Raw tokens are never stored. No DELETE privilege.
REVOKE ALL ON TABLE chatbot_workspace_tokens FROM PUBLIC;
REVOKE ALL ON TABLE chatbot_workspace_tokens FROM :"chatbot_runtime_role";
GRANT SELECT, INSERT, UPDATE ON TABLE chatbot_workspace_tokens TO :"chatbot_runtime_role";

-- Widget tables (0008)
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_widget_conversations,
  chatbot_widget_messages
TO :"chatbot_runtime_role";

-- Knowledge tables (0008)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  chatbot_knowledge_documents,
  chatbot_knowledge_chunks
TO :"chatbot_runtime_role";

-- Review history is append-only (0013). No UPDATE/DELETE grant.
REVOKE ALL ON TABLE chatbot_knowledge_review_events FROM PUBLIC;
REVOKE ALL ON TABLE chatbot_knowledge_review_events FROM :"chatbot_runtime_role";
GRANT SELECT, INSERT ON TABLE chatbot_knowledge_review_events TO :"chatbot_runtime_role";

-- Lead qualification (0014). Settings/snapshots mutate only through guarded
-- services; request history is append-only and cannot be deleted or truncated.
REVOKE ALL ON TABLE
  chatbot_lead_qualification_settings,
  chatbot_lead_qualifications,
  chatbot_lead_qualification_events
FROM PUBLIC;
REVOKE ALL ON TABLE
  chatbot_lead_qualification_settings,
  chatbot_lead_qualifications,
  chatbot_lead_qualification_events
FROM :"chatbot_runtime_role";
GRANT SELECT, INSERT, UPDATE ON TABLE
  chatbot_lead_qualification_settings,
  chatbot_lead_qualifications
TO :"chatbot_runtime_role";
GRANT SELECT, INSERT ON TABLE
  chatbot_lead_qualification_events
TO :"chatbot_runtime_role";

GRANT EXECUTE ON FUNCTION
  chatbot_begin_turn(UUID, TEXT, UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ),
  chatbot_complete_turn(UUID, TEXT, UUID, UUID, TEXT, JSONB, TIMESTAMPTZ),
  chatbot_claim_crm_outbox(TEXT, INTEGER, TIMESTAMPTZ, TIMESTAMPTZ),
  chatbot_apply_lead_qualification(
    TEXT, UUID, TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT,
    UUID, UUID, TIMESTAMPTZ
  ),
  chatbot_lead_qualification_score(TEXT, TEXT, TEXT, TEXT),
  chatbot_lead_qualification_stage(INTEGER, INTEGER),
  chatbot_redact_succeeded_crm_outbox(TIMESTAMPTZ, TIMESTAMPTZ, INTEGER)
TO :"chatbot_runtime_role";

REVOKE CREATE ON SCHEMA public FROM :"chatbot_runtime_role";

COMMIT;
