# Chatbot Database Migrations

These migrations belong to the dedicated chatbot database referenced by `CHATBOT_DATABASE_URL`. Never apply them to the Aureum CRM database unless the database owner has explicitly approved that target.

## Migration 0001

- File: `0001-conversations-and-transcripts.sql`
- SHA-256: `17F14E617AFF7F296B3762484AFCFCA07BD2E7AB8388CA3BAB7CDC0B4B65FC84`
- Scope: conversations, ordered messages, durable turns, atomic begin/complete functions, expiry, closure, and idempotency indexes.

## Migration 0002

- File: `0002-crm-outbox.sql`
- SHA-256: `27C799AB2FC1692145EF2EFED6AF4A2D893125F1268A2B76420F3DA3620982D7`
- Scope: transactional CRM event outbox, delivery-attempt audit history, due/stale indexes, and concurrent-safe claim function.

## Migration 0003

- File: `0003-operations-and-incidents.sql`
- SHA-256: `56DC535F580E48D13B303441C543415C958BCCC0D35504A822ECB9F099CCE999`
- Scope: privacy-safe operational events, monitoring indexes, deduplicated incidents, and append-only incident history.

## Migration 0004

- File: `0004-central-platform-identity.sql`
- SHA-256: `8D8FB92F3A0CEF8089A2AF6EE860DE685453C756CA61C1893DCB92EDD370D3CC`
- Scope: dedicated Chatbot Database sentinel, unique instance identity, environment binding, database-name binding, and schema version 4.

## Migration 0005

- File: `0005-ai-studio-governance.sql`
- SHA-256: `17B35F014300995BB5579B1C188BCC847B854545F7B4F4C908C85E2FC34119BA`
- Scope: named Studio principals, expiring API-key hashes, immutable document revisions, maker-checker release snapshots and approvals, secret-reference integrations, append-only audit, and schema version 5.

## Migration 0006

- File: `0006-agent-registry-and-versions.sql`
- SHA-256: `6F726FBC9D89A332BA48BC6BC3F32299E12F674E5441E160EC5487727DC721C7`
- Scope: agent identities, immutable version snapshots, independent approvals, channel-scoped staging/production deployment tags, append-only deployment history, conversation runtime pins, operational-event version context, and schema version 6.

## Migration 0007

- File: `0007-conversation-flow-builder.sql`
- SHA-256: `CE4551EEC2520B48ED510152FEDEED01A36A2E0E4643B1E50056C2AD16C56EAC`
- Scope: governed flow identities, immutable graph and compiled snapshots, validation evidence, maker-checker approvals, published flow releases, and schema version 7.

## Migration 0008

- File: `0008-auth-widget-knowledge.sql`
- SHA-256: `81FB2CBA9B640420E31CF02A4B9C2258F3AEE4C15A9E6B71341E1655C454E666`
- Scope: authentication tables (chatbot_workspaces, chatbot_users, chatbot_workspace_members), widget configuration columns and conversation/message tables, knowledge base documents and chunks, and schema version 8.

## Migration 0009

- File: `0009-workspace-team-invitations.sql`
- SHA-256: `37C41F2508DA924C476941DBD6B7141B825952264657CED506E378B93DE75A6E`
- Scope: one-time hashed workspace invitation links, expiration, acceptance and revocation lifecycle, and schema version 9. The final runtime-role template grants invitation DML and membership deletion after 0011.

## Migration 0010

- File: `0010-workspace-activity.sql`
- SHA-256: `71A4C1B75934E6CFE11CA0341976B06185E6EE938185C723B4AC4AC60D181A1D`
- Scope: workspace-scoped append-only activity with database-owned timestamps and IDs, constrained non-sensitive details, timeline/filter indexes, and schema version 10. Apply after 0009; the final runtime-role template grants SELECT/INSERT only after 0011. Activity begins with instrumented changes after migration, with no historical backfill.

## Migration 0011

- File: `0011-workspace-api-tokens.sql`
- SHA-256: `FE717A5FB05424B2A7CB8720B6732EC8E5F126205561B62203810B0FD518502F`
- Scope: workspace-scoped SHA-256 token digests, one-time secret issue, explicit revocation, linked safe-cutover rotation, creator membership epochs that prevent reactivation, expiry, read-only analytics scope, and constrained append-only Activity events. Apply only after 0009 and 0010. Reapply `runtime-role-template.sql` for SELECT/INSERT/UPDATE on tokens and no DELETE.

## Migration 0012

- File: `0012-widget-lead-handoff.sql`
- SHA-256: `E1237C59FB60CB2B5E5282D3E8915ED50C696DB0F9161C269724B2E22755AFB0`
- Scope: consented website widget registration linked to a canonical conversation and transactional `lead.registered` CRM outbox event, per-workspace nonce idempotency, bounded registration and chat admission, and schema version 12. Existing anonymous widget rows remain visible as historical conversations but cannot authorize new chat turns.

## Migration 0013

- File: `0013-knowledge-review-publishing.sql`
- SHA-256: `AD3B274F53BEEFA076844D30AB7ECC498DF80D55AAFB8FF26C731DCA1552C644`
- Scope: draft-by-default knowledge, independent approval with expiry, immutable reviewed source/chunks, append-only review history, workspace Activity actions, schema version 13. Existing ready documents become drafts and stop supplying widget/Test Lab evidence until submitted and independently published.

## Migration 0014

- File: `0014-lead-qualification.sql`
- SHA-256: `233095BC7001310B29AF31B83064BA3C4BCF9A07A3CFBA0802BE733DE11BE47E`
- Scope: opt-in fixed-enum lead qualification with explicit versioned disclosure, deterministic scoring, immutable completion snapshots, UUID request idempotency, PII-free `lead.qualified` sequence-two events, registration-success delivery ordering, terminal dependency handling, and bounded seven-day post-delivery payload redaction. Feature default is OFF.


## Staging application

Run from an authorized environment with `psql` installed:

```powershell
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0001-conversations-and-transcripts.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0002-crm-outbox.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0003-operations-and-incidents.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0004-central-platform-identity.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0005-ai-studio-governance.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0006-agent-registry-and-versions.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0007-conversation-flow-builder.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0008-auth-widget-knowledge.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0009-workspace-team-invitations.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0010-workspace-activity.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0011-workspace-api-tokens.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0012-widget-lead-handoff.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0013-knowledge-review-publishing.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0014-lead-qualification.sql
```

Before applying it:

1. Confirm the hostname and database name identify the dedicated chatbot database.
2. Record a schema-only backup or provider restore point.
3. Recalculate SHA-256 and compare it with the value above.
4. Apply in staging before production.

Apply 0009, 0010, and 0011 in order before reapplying this version of the runtime-role template, because it references all three new tables:

```powershell
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -v chatbot_runtime_role=chatbot_runtime -f docs/sql/runtime-role-template.sql
```

Replace `chatbot_runtime` with the dedicated runtime role configured for this database. Verify both invitation-table DML and membership deletion grants with the runtime credential. Team invitations, removals, Activity, and API tokens remain unavailable until their schemas and grants are ready.

For Module 11, verify that migrations 0009, 0010, then 0011 were applied to the dedicated chatbot database before deploying token routes. Reapply the runtime-role template with the actual runtime role. As that role, verify SELECT/INSERT/UPDATE on `chatbot_workspace_tokens`, SELECT/INSERT only on `chatbot_workspace_activity`, and no DELETE on either. In staging, issue a token, confirm the response shows the secret once, call `GET /api/v1/analytics` using its bearer credential, rotate it and verify both credentials work until the old one is revoked, then confirm revoked and expired credentials return unauthorized. Downgrade or remove the creator, verify their active tokens are revoked with audit rows, and confirm promoting or re-inviting them cannot reactivate old credentials. Verify new Activity rows contain `{}` details and never contain token secrets or hashes. Token routes return 503 until the schema and grants are ready.

For Module 12, apply 0012 after 0009–0011 and reapply the final runtime-role template after every required table exists. Registration requires a strong configured `AUTH_SECRET`, approved website origins in `CHATBOT_ALLOWED_ORIGINS`, and the dedicated chatbot database. A registration writes the canonical lead event and linked widget row atomically. The recipient CRM must separately deploy its signed `/api/chatbot/events` receiver, configure the exact trusted chatbot workspace ID, and persist the Unassigned lead before acknowledging. A successful registration means the outbox is **pending**, not that CRM delivery succeeded. Verify a staging receiver and worker schedule before live activation; never drain preview test PII into the production CRM. The widget admits at most 120 new registrations per workspace, 3 per phone, and 12 per trusted edge IP per hour (soft concurrent limits), plus 40 claimed chat attempts per session with a three-second cooldown. Provider/storage failures can consume a claimed attempt to bound model abuse. Avoid logging contact fields or bearer/nonce values.

After applying all migrations, configure the identity row, apply the runtime-role template, and run `npm run db:verify` with the runtime credential. Verify that the operations, Studio, Agent Registry, and Flow Builder tables exist in addition to the conversation and CRM-outbox schema. Do not mark Goal 05 verified until the concurrent duplicate-turn test passes against staging Postgres. Do not mark Goal 06 verified until concurrent claims, stale recovery, duplicate delivery, and dead-event reconciliation pass against staging. Do not mark Goal 09 Ready for QA until the monitor schedule, retention pruning, incident transitions, and drill pass against staging. Do not mark Goal 10 Ready for QA until the central server and separate database identity pass on staging and an isolated restore drill is recorded. Do not mark Goal 11 Ready for QA until named identity, two-person approval, secret isolation, and immutable audit behavior pass on staging. Do not mark Goal 13 Ready for QA until an approved staging agent is deployed, pinned into a conversation, compared, rolled back, and forward-recovered with named evidence. Do not mark Goal 14 Ready for QA until a compiled staging flow is approved, published, executed, and rejection cases are captured with named evidence.

For Module 14, apply 0013 only against a separate staging chatbot database after 0009–0012. Reapply runtime-role-template.sql with the actual runtime role and verify chatbot_knowledge_review_events grants are SELECT/INSERT only. Review processed content as an owner/admin, submit it, and have a different active owner/admin publish it with a future expiry no more than 365 days away. Verify draft, rejected, withdrawn, and expired documents never feed the widget or Test Lab. Legacy ready documents become drafts and need explicit review before they can answer customers. Do not run this migration on the shared production/preview database without an isolated rehearsal, restore point, and planned knowledge reapproval.

For Module 15, rehearse 0014 only on a disposable or isolated staging chatbot database after 0013, then reapply the runtime-role template. Keep qualification OFF until the paired CRM receiver accepts the strict `lead.qualified` contract. Verify disclosure precedes answers, UUID replay is stable, changed replay conflicts, all four fixed questions complete once, score fixtures match, email preference is offered only from the persisted non-sensitive registration flag, and completed snapshots/history reject UPDATE, DELETE, and TRUNCATE. Verify sequence two cannot be claimed before sequence one succeeds and becomes dead when sequence one is dead or missing. The worker redacts succeeded outbox payloads after seven days while retaining event metadata and delivery attempts. Never log either outbox payload.
