# AI Studio Audit

Each successful governed mutation writes an audit row in the same database statement as the resource change. Audit rows include a unique request ID, named actor ID, action, resource identity, outcome, timestamp, and non-secret metadata.

Document revisions, release approvals, and audit rows are protected by database triggers that reject update and delete operations. Application rollback must not remove this evidence.

The application deliberately excludes document content, integration settings, raw API keys, credentials, customer messages, and personal registration data from audit metadata. API-key authentication hashes the presented value before lookup.

Denied and malformed requests receive stable, non-sensitive error codes. Hosting/security logs should collect these access events after the approved identity provider and log destination are selected; raw authorization headers must be redacted at ingestion. Retention, export, and legal-access rules require organizational approval before production verification.
