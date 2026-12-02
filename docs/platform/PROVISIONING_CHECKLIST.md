# Central Platform Provisioning Checklist

## Central server

- Record project/team identifiers, staging URL, deployment ID, framework, Node.js version, region, and rollback target.
- Configure `CHATBOT_SERVER_ID`, exact HTTPS `CHATBOT_PUBLIC_BASE_URL`, deployment environment, and server region.
- Keep only `website` active and `CHATBOT_SAFE_MODE=true`.
- Configure public origins explicitly; never use `*`.
- Store internal, operations, cron, CRM, AI, and runtime database secrets as server-only encrypted variables.
- Confirm no server variable named `CRM_DATABASE_URL` exists.

## Dedicated Chatbot Database

- Provision through the connected hosting marketplace when possible; otherwise use an existing approved Neon account.
- Select the closest supported region to the central server.
- Use a distinct provider project/branch or database for staging and production.
- Keep the migration-owner credential outside the deployed runtime.
- Apply migrations in numeric order and record their SHA-256 values.
- Configure the identity row and copy its instance UUID into the matching server environment.
- Apply the runtime-role grants and run the read-only database verifier.

## Activation evidence

- `/api/internal/release-readiness` returns HTTP 200 and `database_boundary_and_schema_ready`.
- `/api/internal/platform-topology` returns the intended server ID, region, database instance, environment, and `directDatabaseAccess: false` for CRM.
- The sixteen-check staging smoke suite passes, including the Studio, Agent Registry, and Flow Builder authentication boundaries plus protected reliability status.
- One synthetic registration reaches the CRM through the outbox without any direct CRM database connection.
- Operational monitoring runs for 24 hours with no identity or topology incident.
- Backup and isolated restore evidence is attached to the release record.

Provisioning is an external infrastructure action. Do not mark Goal 10 Ready for QA based only on local code or screenshots.
