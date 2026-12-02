# Goal 10 - Central Server and Separate Chatbot Database

**Status:** In progress  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal10.v1`  
**Topology contract:** `aureum-central-topology-2026-11-30.v1`  
**Identity migration version:** 4; **current candidate schema:** 5  
**Topology endpoint:** `GET /api/internal/platform-topology`

## Implemented locally

- One central Next.js server boundary for public channels, AI orchestration, control APIs, CRM outbox delivery, and operations.
- One dedicated serverless PostgreSQL database for chatbot-owned conversations, transcripts, outbox state, operational events, and incidents.
- A database identity sentinel with unique instance ID, environment binding, logical database name, purpose, and schema version.
- Fail-closed verification of database URL/name, instance ID, environment, schema, and least-privilege runtime role before application queries.
- Explicit prohibition of `CRM_DATABASE_URL`; CRM integration remains the signed HTTPS outbox contract only.
- Protected topology output with no credentials or connection URLs.
- Separate migration-owner and runtime-role procedure; the deployed runtime receives no DDL privileges.
- Safe database bootstrap and read-only verification scripts.
- Staging smoke coverage for server role, Chatbot Database purpose, CRM boundary, and active website channel.
- Provisioning, ownership, backup/restore, and recovery documentation.

## Gate state

The central platform contract is implemented locally, but Goal 10 cannot be marked Ready for QA or Verified until real infrastructure exists. Required external evidence:

- An identified central-server project with exact staging URL, region, team, and deployment ID.
- A dedicated staging Chatbot Database that is not the CRM database.
- Migrations 0001-0005 applied by the migration owner and migration checksums recorded.
- Database identity configured and `CHATBOT_DATABASE_INSTANCE_ID` stored in the staging environment.
- A separate `chatbot_runtime` login with only the documented DML/function grants.
- Successful `npm run db:verify` using the runtime credential.
- Successful protected topology and release-readiness responses on staging.
- Provider point-in-time recovery enabled where available, encrypted logical backup evidence, and one isolated restore drill.
- Installed dependency typecheck, full Vitest suite, lint, production build, and sixteen-check staging smoke run.

No database or server has been provisioned or modified by the local implementation.
