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
- SHA-256: `F03B24C1A5CF529986363529CA9682E55A9F43D919772AB4A7344731A12F442F`
- Scope: workspace invitation lifecycle, pending-invitation uniqueness, and schema version 9.

## Migration 0010

- File: `0010-workspace-activity.sql`
- SHA-256: `F104601DEE2FE3D9457D3CF61D3DF3B45B7721D32CB29B1044C4952327471547`
- Scope: bounded append-only workspace activity, validation triggers, timeline indexes, and schema version 10.

## Migration 0011

- File: `0011-workspace-api-tokens.sql`
- SHA-256: `F1F952E74B66F0D936CB49CC7A782BB75B636EB415F250C1672AE0150ABAECDB`
- Scope: workspace API token hashes, token epochs, activity event extensions, and schema version 11.

## Migration 0012

- File: `0012-widget-lead-handoff.sql`
- SHA-256: `68883FDD2D839C7BA7609193D8CDDDA8330F06BD8AC71ECBF5FDD5D44BCE662E`
- Scope: allowed widget origins, canonical lead-bound conversations, replay-safe turn admission, rate-limit indexes, and schema version 12.

## Migration 0013

- File: `0013-create-runtime-role.sql`
- SHA-256: `81521DD4CB5D04899085420A7F30AACFB693808FF0935E8DE93D120BD3E44A23`
- Scope: idempotent `chatbot_runtime` login role with database connectivity, application DML, required stored-procedure execution, and no application-schema DDL.

## Migration 0014

- File: `0014-channel-conversations.sql`
- Scope: channel connection bindings, canonical external conversations, and webhook message deduplication for WhatsApp and future channels.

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
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0013-create-runtime-role.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0014-channel-conversations.sql
```

Before applying it:

1. Confirm the hostname and database name identify the dedicated chatbot database.
2. Record a schema-only backup or provider restore point.
3. Recalculate SHA-256 and compare it with the value above.
4. Apply in staging before production.

After applying all migrations, configure the identity row, set the `chatbot_runtime` password in Neon, remove the migration-owner credential, and run `npm run db:verify` with the runtime credential. Verify that the operations, Studio, Agent Registry, Flow Builder, widget admission, and knowledge tables exist in addition to the conversation and CRM-outbox schema. Do not mark Goal 05 verified until the concurrent duplicate-turn test passes against staging Postgres. Do not mark Goal 06 verified until concurrent claims, stale recovery, duplicate delivery, and dead-event reconciliation pass against staging. Do not mark Goal 09 Ready for QA until the monitor schedule, retention pruning, incident transitions, and drill pass against staging. Do not mark Goal 10 Ready for QA until the central server and separate database identity pass on staging and an isolated restore drill is recorded. Do not mark Goal 11 Ready for QA until named identity, two-person approval, secret isolation, and immutable audit behavior pass against staging. Do not mark Goal 13 Ready for QA until an approved staging agent is deployed, pinned into a conversation, compared, rolled back, and forward-recovered with named evidence. Do not mark Goal 14 Ready for QA until a compiled staging flow is approved, published, executed, and rejection cases are captured with named evidence.

