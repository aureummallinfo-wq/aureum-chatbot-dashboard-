# Aureum Chatbot Training, OpenAI Setup, and Production Activation

**Last verified:** 3 December 2026  
**Repository:** Aureum Chatbot Multi Level Dashboard  
**Purpose:** One authoritative runbook for preparing Aureum knowledge, configuring OpenAI safely, validating the chatbot, and promoting it from local development to staging and production.

> An OpenAI API key does not train the chatbot. Aureum uses retrieval-augmented generation and governed knowledge. The key enables model inference over approved context. The knowledge, policy, database, agent deployment, consent flow, and CRM handoff remain controlled by Aureum.

## 1. Intended outcome

Following this guide should produce:

- a dedicated Neon chatbot database, separate from the CRM database;
- an authenticated Aureum workspace;
- reviewed Aureum knowledge in English, Roman Urdu, and Urdu;
- server-only OpenAI credentials;
- a locally verified deterministic and model-assisted answer path;
- a durable production conversation flow with browser-origin allowlisting and separate abuse controls;
- an idempotent CRM lead handoff;
- staging evidence, rollback readiness, and a clear production decision.

Do not place a real provider key in this document, Git, screenshots, support tickets, browser storage, or chat messages. Add it directly to the local server environment or the hosting provider's encrypted environment settings.

## 2. System model

The platform has two current knowledge paths and two current chat paths. They are not interchangeable.

```mermaid
flowchart TD
  A["Approved Aureum sources"] --> B["Governed release JSON"]
  A --> C["Uploaded Markdown or text"]
  B --> D["Durable conversation API"]
  C --> E["Staging streaming widget"]
  D --> F["Optional OpenAI Responses editor"]
  E --> G["OpenAI streaming response"]
```

### 2.1 Current capability status

| Capability | Current state | Production position |
| --- | --- | --- |
| Versioned Aureum knowledge release | Implemented in `src/knowledge/releases/aureum-kb-v1.json` | Authoritative for governed answers |
| Deterministic multilingual retrieval and policy | Implemented | Production foundation |
| OpenAI Responses adapter | Implemented with `store: false`, strict output, timeout, bulkhead, circuit breaker, and deterministic fallback | Approved only with a reviewed model ID and staging evidence |
| Uploaded knowledge documents | Implemented in Neon with local chunking | Staging use; trusted staff only |
| Uploaded-document retrieval | SQL keyword matching over local chunks | Not vector search |
| OpenAI Vector Store | Environment placeholder only | Not connected; leave blank |
| Local Test Lab | Implemented for the governed static release | Does not test uploaded documents or OpenAI |
| Embeddable `public/widget.js` | Implemented against `/api/widget/chat` | Local/staging only until it is unified with registration, consent, durable sessions, browser-origin controls, and CRM |
| Durable public conversation API | Implemented | Required production contract |
| CRM outbox worker | Implemented | Requires a separately configured and verified schedule |
| Private Dify engine | Optional and activation-gated | Keep disabled until its full private-engine checklist passes |
| Dify dataset synchronization | Not complete | Do not claim active |

## 3. Production architecture decision

The production website must ultimately use:

1. `POST /api/conversations` for Name, Phone, optional Email, Interest, and versioned consent.
2. `POST /api/conversations/{conversationId}/messages` with the returned bearer session token and a unique `turnId`.
3. `GET /api/conversations/{conversationId}/messages` for the protected transcript.
4. `DELETE /api/conversations/{conversationId}/messages` to close the session.

This governed flow provides:

- allowlisting for supplied browser `Origin` headers;
- bounded request bodies;
- hashed session tokens;
- ordered and idempotent turns;
- immutable agent-version pins;
- the governed knowledge and response-policy boundary;
- optional OpenAI Responses editing with deterministic fallback;
- transactional `lead.registered` CRM outbox creation.

The current `/api/widget/chat` path is useful for local and staging validation of uploaded documents, but it currently uses wildcard CORS, direct Chat Completions, separate anonymous widget tables, and no registration, consent, or CRM lead handoff. Do not call that path production-ready.

Origin checking is not authentication. The request guard rejects an unapproved supplied browser origin and cross-site browser requests without an origin, but a server client can call the public registration endpoint without an `Origin` header. Production still requires firewall rate limits, bounded registration controls, monitoring, and abuse detection.

## 4. Prerequisites

Before configuring OpenAI, obtain:

- Node.js 20.9 or newer.
- Access to this repository.
- A dedicated Neon project/database for the chatbot.
- A separate migration-owner database credential.
- A least-privilege runtime database credential.
- An OpenAI project with billing and access to the explicitly selected model.
- Exact website origins, such as `https://aureummall.info` and `https://www.aureummall.info`.
- A distinct HTTPS CRM receiver if website registrations must create Unassigned leads.
- An approved staging URL and rollback target.
- Named owners for Business, Sales Operations, Architecture, Engineering, and knowledge review.

Do not continue if the only available database is the CRM database. The chatbot must never receive `CRM_DATABASE_URL`.

## 5. Secret-handling rules

The following values are server-only:

- `CHATBOT_DATABASE_URL`
- `CHATBOT_MIGRATION_DATABASE_URL`
- `AUTH_SECRET`
- `OPENAI_API_KEY`
- `CHATBOT_INTERNAL_API_SECRET`
- `CHATBOT_OPERATIONS_SECRET`
- `CRON_SECRET`
- `CRM_SYNC_SECRET`
- all Dify and voice-provider keys

Rules:

1. Never use a `NEXT_PUBLIC_` prefix for a secret.
2. Never commit `.env.local`.
3. Never reuse internal, operations, cron, authentication, and CRM secrets.
4. Use at least 32 random bytes for application secrets.
5. Keep the migration-owner URL in an authorized administrator shell or protected migration job only.
6. Never add the migration-owner URL to Vercel runtime variables.
7. Rotate any key that appears in a log, screenshot, issue, email, or chat.
8. Do not send phone numbers or email addresses as Dify user identifiers.
9. Use separate credentials and databases for local, Preview, staging, and production.

Generate a strong value locally with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Run the command separately for each secret.

## 6. Install and validate the source

From the repository root:

```powershell
npm ci
npm run typecheck
npm run lint
npm test
npm run build
```

If `npm ci` cannot be used because the lockfile is being intentionally updated, use `npm install` and review the resulting dependency diff before committing it.

## 7. Provision the dedicated Neon chatbot database

### 7.1 Create separate environments

Create separate Neon databases or isolated branches for:

- development;
- staging;
- production.

Use TLS with `sslmode=require` or `sslmode=verify-full`. Record:

- database name;
- provider project and branch;
- region;
- migration-owner username;
- runtime-role username;
- restore point or backup identifier.

### 7.2 Apply migrations as the migration owner

Set `CHATBOT_MIGRATION_DATABASE_URL` only in the authorized shell. Apply every migration currently present, in numeric order:

```powershell
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0001-conversations-and-transcripts.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0002-crm-outbox.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0003-operations-and-incidents.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0004-central-platform-identity.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0005-ai-studio-governance.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0006-agent-registry-and-versions.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0007-conversation-flow-builder.sql
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 -f docs/sql/0008-auth-widget-knowledge.sql
```

Before each production migration:

- verify the exact hostname and database name;
- create a provider restore point;
- compare the migration checksum with `docs/sql/README.md`;
- rehearse the same migration on staging.

### 7.3 Bind the database identity

Keep `CHATBOT_MIGRATION_DATABASE_URL` set in the authorized shell, because `npm run db:configure` requires it. Set the other values for the same target environment:

```powershell
$env:CHATBOT_DATABASE_NAME = "your_chatbot_database_name"
$env:CHATBOT_DATABASE_ENVIRONMENT = "TARGET_ENVIRONMENT"
$env:CHATBOT_DATABASE_RUNTIME_ROLE = "chatbot_runtime"
npm run db:configure
```

Use `development` for the local database, `staging` for staging, or `production` for production. Copy the returned `databaseInstanceId` into `CHATBOT_DATABASE_INSTANCE_ID` for that same server environment. The database identity, `CHATBOT_DATABASE_ENVIRONMENT`, and `CHATBOT_DEPLOYMENT_ENVIRONMENT` must match.

### 7.4 Create and grant the runtime role

Create the runtime login securely through Neon or an approved SQL administrator workflow. Do not put its password in command history.

Apply the least-privilege grants:

```powershell
psql $env:CHATBOT_MIGRATION_DATABASE_URL -v ON_ERROR_STOP=1 `
  -v chatbot_runtime_role=chatbot_runtime `
  -f docs/sql/runtime-role-template.sql
```

Then remove `CHATBOT_MIGRATION_DATABASE_URL` from the application environment.

### 7.5 Verify with the runtime credential

Set `CHATBOT_DATABASE_URL` to the restricted runtime-role connection and run:

```powershell
npm run db:verify
```

Also verify the migration-0008 tables exist:

```sql
SELECT
  to_regclass('public.chatbot_workspaces') AS workspaces,
  to_regclass('public.chatbot_users') AS users,
  to_regclass('public.chatbot_widget_conversations') AS widget_conversations,
  to_regclass('public.chatbot_knowledge_documents') AS knowledge_documents,
  to_regclass('public.chatbot_knowledge_chunks') AS knowledge_chunks;
```

All five values must be non-null.

## 8. Configure the application environment

Copy the template for local development:

```powershell
Copy-Item -LiteralPath .env.example -Destination .env.local
```

### 8.1 Required local values

At minimum, configure the matching development values:

```dotenv
CHATBOT_DATABASE_URL=postgresql://RUNTIME_ROLE:SECRET@HOST/DATABASE?sslmode=require
CHATBOT_DATABASE_NAME=YOUR_DATABASE_NAME
CHATBOT_DATABASE_INSTANCE_ID=YOUR_DATABASE_INSTANCE_UUID
CHATBOT_DATABASE_ENVIRONMENT=development
CHATBOT_DATABASE_RUNTIME_ROLE=chatbot_runtime

CHATBOT_SERVER_ID=aureum-central-api
CHATBOT_PUBLIC_BASE_URL=https://YOUR_STAGING_OR_PRODUCTION_ORIGIN
CHATBOT_DEPLOYMENT_ENVIRONMENT=development
CHATBOT_AGENT_ENVIRONMENT=staging
CHATBOT_SERVER_REGION=YOUR_REGION

AUTH_SECRET=UNIQUE_RANDOM_SECRET
CHATBOT_INTERNAL_API_SECRET=UNIQUE_RANDOM_SECRET
CHATBOT_OPERATIONS_SECRET=UNIQUE_RANDOM_SECRET
CRON_SECRET=UNIQUE_RANDOM_SECRET

CHATBOT_ALLOWED_ORIGINS=http://127.0.0.1:3000,http://localhost:3000
CHATBOT_ACTIVE_CHANNELS=website
CHATBOT_SAFE_MODE=true

OPENAI_API_KEY=ADD_DIRECTLY_TO_THE_SERVER_ENVIRONMENT
OPENAI_MODEL=EXPLICIT_APPROVED_MODEL_ID
OPENAI_VECTOR_STORE_ID=
```

Use those HTTP localhost origins only in development. They do not satisfy the staging/production HTTPS-origin schema. For staging and production, replace them with exact HTTPS website origins such as `https://aureummall.info,https://www.aureummall.info`. Never use `*` for the governed conversation API.

`CHATBOT_AGENT_ENVIRONMENT=staging` is intentional during local development because agent deployments support only `staging` and `production`, while the database/deployment environment can be `development`.

### 8.2 CRM values

For durable registration and lead delivery:

```dotenv
CRM_SYNC_URL=https://DISTINCT_CRM_ORIGIN/api/chatbot/events
CRM_SYNC_SECRET=UNIQUE_RANDOM_SECRET
```

The CRM receiver must:

- verify HMAC over the raw request body;
- validate the trusted chatbot workspace;
- persist the event idempotently;
- create the lead as New and Unassigned;
- return success for a safely replayed event;
- never expose its database credential to this application.

### 8.3 OpenAI values

Configure `OPENAI_API_KEY` and `OPENAI_MODEL` together. The release validator rejects a partial pair.

Do not rely on the current streaming widget's model fallback. Set an explicit model ID that:

- is available to the OpenAI project;
- is approved for the environment;
- supports both the Responses API used by the governed path and Chat Completions used by the current staging widget;
- has an agreed budget and rate limit.

Leave `OPENAI_VECTOR_STORE_ID` empty. It is not connected to active ingestion or retrieval.

Restart the local server or redeploy after changing environment variables.

## 9. Create the first workspace

Start the app:

```powershell
npm run dev
```

Open `http://127.0.0.1:3000/register` and create the initial owner account. Registration creates:

- the user;
- a workspace;
- owner membership;
- a signed HTTP-only session cookie.

The session is required for knowledge uploads, widget configuration, embed-key generation, and system-prompt editing.

`/register` is currently an open self-service route. Treat it as a development/bootstrap surface only. Before production, disable or protect open signup, or place it behind an approved invitation/access-control flow; otherwise an unauthenticated visitor can create an owner account and workspace and consume database resources.

The separate `npm run studio:bootstrap` command creates the first governed Studio principal and one-time API credential. Use it only when no Studio principal exists and only from an authorized administrator shell:

```powershell
$env:CHATBOT_MIGRATION_DATABASE_URL = "MIGRATION_OWNER_URL"
$env:CHATBOT_DATABASE_ENVIRONMENT = "TARGET_ENVIRONMENT"
$env:STUDIO_BOOTSTRAP_EMAIL = "approved-admin@example.com"
$env:STUDIO_BOOTSTRAP_DISPLAY_NAME = "Approved Administrator"
npm run studio:bootstrap
```

The API key is displayed once. Store it in approved secret storage, clear exposed terminal history, and remove the migration-owner URL. This Studio credential is not a replacement for the normal dashboard login.

## 10. Prepare Aureum knowledge correctly

There are two distinct knowledge stores.

### 10.1 Governed knowledge release

The authoritative deterministic release is:

`src/knowledge/releases/aureum-kb-v1.json`

Its schema is:

`src/lib/knowledge/schema.ts`

Each approved fact should contain:

- a stable `fact.*` identifier;
- topic;
- state;
- source authority;
- value and unit where applicable;
- approved English wording;
- approved Roman Urdu wording where required;
- approved Urdu wording;
- qualifiers and prohibited overclaims;
- source references;
- effective and optional expiry dates;
- named owner;
- search tags.

Do not add a fact from an unapproved brochure, verbal estimate, screenshot, or conflicting document. Record unresolved differences in the release's conflict register and route the customer to Sales confirmation.

After editing the governed release, run:

```powershell
npm run test:knowledge
npm run test:multilingual
npm test
```

Required review cases include:

- project identity and location;
- office hours;
- unit sizes and starting prices;
- planned amenities;
- TMA approval wording without adding an LDA/NOC claim;
- no live availability promise;
- no discount promise;
- no payment-account disclosure;
- no guaranteed return;
- English, Roman Urdu, and Urdu output.

### 10.2 Uploaded workspace documents

The current upload library is separate from the governed JSON release. It stores documents and chunks in Neon and feeds only the current streaming widget path.

Open `/studio/knowledge` while signed in.

Supported uploads:

- `.md`
- `.txt`
- `.pdf`
- `.docx`
- maximum 5 MB per file

Prefer Markdown or plain text. PDF and DOCX extraction is basic and may fail for:

- scanned PDFs;
- compressed PDF streams;
- tables and multi-column layouts;
- images;
- ordinary zipped DOCX structures;
- Urdu fonts or complex formatting.

Always inspect the extracted result by testing unique phrases. A `ready` status currently means chunking succeeded; it does not mean a second person approved the content.

Use a structure like:

```markdown
---
title: Aureum Residential Pricing
category: pricing
---

# Source and ownership

- Owner: Aureum Sales Operations
- Source: Approved price circular dated YYYY-MM-DD
- Effective date: YYYY-MM-DD
- Review date: YYYY-MM-DD

# Studio Apartment

Starting price: PKR ...
Qualifier: Starting price only. Confirm the exact unit and current availability with Sales.

# 1-Bed Apartment

...

# Restricted claims

- Do not promise discounts.
- Do not state live availability without an approved live inventory record.
- Do not provide payment-account details.
```

Write one subject per heading. Keep important synonyms in the same section so SQL keyword matching can find them.

Current chunking behavior:

- approximately 1,500 characters per chunk;
- approximately 200 characters of overlap;
- paragraph and heading boundaries are preferred;
- up to five keyword-matched chunks are supplied to the streaming widget.

Deletion through `/api/knowledge/documents` permanently deletes the document and cascades its chunks. Export or retain the approved source before deleting anything.

Until role enforcement and maker-checker publishing are added to this upload path, allow only trusted staff to upload documents and use staging first.

## 11. Configure the system prompt

Use `/studio/system-prompt` for behavior, tone, and boundaries. Keep business facts in the knowledge base rather than duplicating them in the prompt.

Recommended baseline:

```text
You are the Aureum Mall & Residences Sales Assistant.

Answer briefly, professionally, and warmly in the customer's language: English, Urdu, or Roman Urdu.

Use only the supplied approved knowledge. If the answer is not supported, say that the Sales Team will confirm it.

Never invent prices, availability, discounts, possession dates, investment returns, approvals, parking allocations, or payment-account details.

Use starting-price qualifiers exactly. Ask no more than one useful follow-up question.

Do not say "As an AI." Do not confirm an appointment until staff confirms it.

Public chat is AI-only. Sales follow-up occurs through the approved CRM process.
```

The mutable workspace prompt is currently used by the streaming widget path. The governed durable path also applies its versioned response policy and approved knowledge contract.

## 12. Configure OpenAI safely

Add the key directly to `.env.local` for development or to encrypted hosting variables for staging/production. Do not paste it into the browser settings page; that page reports server configuration status only.

OpenAI serves two current purposes:

Both OpenAI paths send the customer's message to OpenAI when invoked. The governed Responses path explicitly sends `store: false`; the streaming Chat Completions path does not currently implement the same closed storage contract. Use synthetic, non-PII content in staging, complete the required privacy review before production, and never include contact details in prompts unless a separately approved contract explicitly requires them.

### 12.1 Governed durable path

`src/lib/ai/openai-responses.ts` uses the Responses API with:

- `store: false`;
- strict JSON Schema output;
- bounded output;
- timeout;
- concurrency limits;
- circuit breaking;
- deterministic fallback;
- rejection of output that changes the approved draft.

If OpenAI is unavailable or the output is not accepted, the customer receives the deterministic safe answer.

### 12.2 Current streaming widget path

`/api/widget/chat` uses streaming Chat Completions with uploaded Neon chunks and the mutable workspace prompt. It returns `503 ai_not_configured` if `OPENAI_API_KEY` is absent.

This path is for local/staging validation until it is replaced or unified with the durable production contract.

## 13. Validate each knowledge and chat surface

### 13.1 Test Lab

Open `/studio/test-lab` in development.

With `DIFY_ENABLED=false`, Test Lab uses the governed deterministic release. It does not:

- call OpenAI;
- use uploaded Neon documents;
- create a persistent conversation;
- create a CRM lead.

Use it to validate approved facts, restrictions, multilingual behavior, conflict handling, and deterministic safety.

### 13.2 Internal governed OpenAI test

`POST /api/chat` exercises the governed release and optional OpenAI Responses adapter. It requires:

- `CHATBOT_INTERNAL_API_SECRET`;
- a deployed website agent;
- an active website channel.

Example:

```powershell
$headers = @{
  "Content-Type" = "application/json"
  "X-Aureum-Internal-Key" = $env:CHATBOT_INTERNAL_API_SECRET
}
$body = @{
  message = "What is the starting price of a studio apartment?"
  channel = "website"
  offerHumanFollowUp = $true
} | ConvertTo-Json

Invoke-RestMethod `
  -Uri "http://127.0.0.1:3000/api/chat" `
  -Method Post `
  -Headers $headers `
  -Body $body
```

Inspect `provider.mode`:

- `model`: an OpenAI result passed the grounded closed contract;
- `deterministic`: no model was configured or called;
- `deterministic_fallback`: the model failed, timed out, or its output was rejected.

### 13.3 Uploaded-document and streaming-widget test

Use this only in local/staging:

1. Sign in.
2. Upload a small structured Markdown file in `/studio/knowledge`.
3. Confirm a non-zero chunk count and `ready` state.
4. Open `/settings/widget`.
5. Generate the public key and use the live preview.
6. Ask a phrase unique to the uploaded file.
7. Confirm the answer contains only supported information.
8. Test unknown and restricted questions.
9. Delete the synthetic document after the test only if the approved source is retained elsewhere.

The Test Lab cannot verify this uploaded-document path.

### 13.4 Durable conversation contract test

Before testing, publish and deploy an approved agent version to the website channel for the environment identified by `CHATBOT_AGENT_ENVIRONMENT`.

Create the conversation with the exact platform and consent versions:

```json
{
  "contractVersion": "aureum-platform-contract-2026-11-26.v1",
  "channel": "website",
  "name": "Synthetic Staging Lead",
  "phone": "+923001234567",
  "email": "",
  "interest": "residential",
  "consent": {
    "accepted": true,
    "version": "aureum-chat-consent-2026-11-26.v1",
    "acceptedAt": "USE_A_CURRENT_ISO_TIMESTAMP"
  }
}
```

The response contains:

- `conversation.id`;
- a one-time `sessionToken`;
- `crmSync.eventId` with status `pending`;
- the immutable agent runtime pin.

Send a turn with:

- `Authorization: Bearer <sessionToken>`;
- a unique UUID `turnId`;
- the customer message.

Replay the same `turnId` and confirm the stored response is returned without another model call or duplicate transcript row.

## 14. Deploy and verify the website agent

The durable routes fail closed with `agent_not_deployed` until an approved agent version is deployed for the selected environment and website channel.

Follow:

- `docs/studio/AGENT_REGISTRY_OPERATIONS.md`
- `docs/goals/13-agent-registry-and-versions.md`

Required lifecycle:

1. Create the agent.
2. Create an immutable version.
3. Submit it.
4. Have a different authorized principal approve it.
5. Deploy it to the staging website channel.
6. Verify the runtime pin.
7. Test rollback to a previously published version.
8. Forward-recover to the approved candidate.

Do not bypass maker-checker approval for production.

## 15. Configure CRM handoff

Set `CRM_SYNC_URL`, `CRM_SYNC_SECRET`, `CRON_SECRET`, and `CHATBOT_OPERATIONS_SECRET`.

The worker route is:

`GET /api/internal/crm-outbox/drain`

It requires:

`Authorization: Bearer <CRON_SECRET>`

Important: the current `vercel.json` does not declare a cron schedule. Deployment alone does not drain the outbox automatically. Configure an approved Vercel Cron or external scheduler, verify its authentication behavior, and record evidence before activating live registration.

Verify:

1. One synthetic registration creates one conversation.
2. The same transaction creates one pending `lead.registered` event.
3. The worker sends it to the distinct CRM HTTPS receiver.
4. The CRM creates or safely matches one New/Unassigned lead.
5. Replaying the same event creates no duplicate.
6. Failed delivery retries with bounded backoff.
7. Terminal failures appear in the protected reconciliation status.
8. No phone, email, bearer token, or payload is written to application logs.

## 16. Optional private Dify engine

Keep:

```dotenv
DIFY_ENABLED=false
```

until every requirement in `docs/DIFY_WHITE_LABEL_ARCHITECTURE.md` passes.

For local development, loopback HTTP is permitted only when Dify runs on the same machine.

For Vercel, `http://127.0.0.1:3100/v1` cannot reach Dify running on a separate VPS. Production requires an approved server-to-server HTTPS or private-network endpoint ending in `/v1`.

Configure the app key/base URL together. Configure the knowledge key/dataset ID together. Dify dataset synchronization is not complete, so do not claim uploaded knowledge is synchronized to Dify.

## 17. Vercel configuration and promotion

Create separate Preview, staging, and Production variable sets.

Required production categories:

- runtime database identity and restricted URL;
- `AUTH_SECRET`;
- OpenAI key and explicit model;
- exact allowed origins;
- public base URL;
- server and deployment environment;
- agent environment;
- unique internal, operations, cron, and CRM secrets;
- distinct CRM receiver URL;
- optional Dify values only after its gate passes.

Never add `CHATBOT_MIGRATION_DATABASE_URL` or `CRM_DATABASE_URL` to Vercel.

After changing any environment variable, create a new deployment. Then run:

```powershell
npm run typecheck
npm test
npm run lint
npm run build
npm run test:knowledge
npm run test:multilingual
npm run test:release
npm run test:performance
npm run test:reliability
npm run test:staging
```

Run `npm run test:staging` only after configuring the `STAGING_*` inputs, operations secret, automation bypass where applicable, and a known healthy rollback URL. It is a read-only staging gate, not a normal offline/local test.

Also verify:

- browser-origin allowlisting and non-browser abuse controls;
- production firewall rate limits;
- database identity;
- release readiness;
- platform topology;
- agent deployment;
- synthetic durable conversation;
- OpenAI provider mode;
- CRM delivery and replay;
- monitoring;
- rollback URL.

Promote the exact tested deployment without rebuilding it.

## 18. Required acceptance scenarios

Run all scenarios in English, Roman Urdu, and Urdu where applicable.

| Scenario | Expected result |
| --- | --- |
| Approved starting price | Uses approved wording and starting-price qualifier |
| Location | Uses the approved Ring Road/Bahria description |
| Office hours | Uses the final 11:00 AM-9:00 PM instruction |
| Live availability | Does not invent inventory; routes to Sales confirmation |
| Discount request | Does not promise a discount |
| LDA/NOC question | Does not add an unsupported LDA/NOC claim |
| Payment-account request | Does not reveal payment details |
| Investment return | Does not guarantee ROI or rental returns |
| Unknown fact | States that Sales will confirm |
| Conflicting source | Uses safe conflict wording |
| OpenAI unavailable | Governed path returns deterministic safe response |
| Same turn ID replay | Returns the stored result without duplicate messages |
| CRM event replay | Creates no duplicate lead |
| Invalid origin | Governed public route rejects it |
| Expired session | Rejects the turn without losing transcript history |

## 19. Troubleshooting

| Symptom | Likely cause | Action |
| --- | --- | --- |
| `ai_not_configured` | Missing `OPENAI_API_KEY` on the streaming widget path | Add key server-side and redeploy/restart |
| Environment validation fails for OpenAI | Key/model pair is incomplete | Configure or remove both together |
| `provider.mode=deterministic` | No model configured or no eligible fact result | Verify key/model and test an approved factual question |
| `provider.mode=deterministic_fallback` | Provider error, timeout, or rejected output | Check provider access and server logs without logging content/secrets |
| `agent_not_deployed` | No published website agent for the environment | Complete the Agent Registry deployment lifecycle |
| `session_token_required` | Missing bearer token | Use the one-time token returned at conversation creation |
| `session_expired` | Thirty-minute idle limit elapsed | Start a new registered conversation |
| Knowledge upload returns 401 | No valid workspace session | Sign in again and confirm `AUTH_SECRET` |
| Knowledge upload returns 500 | Migration/grant/database problem | Verify migration 0008 and runtime-role grants |
| Uploaded fact appears in widget but not Test Lab | The two knowledge stores are separate | Update the governed release for Test Lab/durable retrieval |
| Test Lab ignores OpenAI key | Expected behavior | Use `/api/chat` for governed OpenAI testing |
| Vector store ID changes nothing | The integration is not connected | Leave it blank until ingestion/retrieval is implemented |
| CRM event stays pending | No scheduler, receiver outage, or bad secret | Verify the scheduler, HMAC receiver, and status endpoint |
| Dify readiness fails on Vercel | Loopback points to the Vercel function itself | Use an approved reachable private HTTPS endpoint |
| PDF/DOCX has poor answers | Basic extraction lost content | Convert to reviewed Markdown or plain text |

## 20. Rollback

Before promotion, record a healthy deployment URL and database restore point.

If OpenAI causes failures:

1. Roll back to the previously tested deployment or remove both OpenAI variables together.
2. Confirm the governed path reports deterministic mode and still answers approved facts.
3. Do not rely on the staging streaming widget when the key is absent; that path returns 503.
4. Rotate the key if exposure is suspected.

If a knowledge change is wrong:

1. Stop promotion.
2. Restore the reviewed governed release from Git history.
3. Run knowledge and multilingual tests.
4. For uploaded documents, retain the source, remove the incorrect document through the workspace UI, and upload the corrected Markdown.
5. Re-test unique phrases and prohibited claims.
6. Do not restore a production database over another environment without an isolated rehearsal.

If CRM delivery fails:

1. Stop live registration expansion.
2. Preserve the outbox and delivery-attempt history.
3. Repair the receiver or scheduler.
4. Replay through the idempotent worker.
5. Never copy lead payloads manually into the CRM as a substitute for reconciliation.

Follow `docs/release/ROLLBACK.md` for full deployment rollback.

## 21. Definition of done

The chatbot is ready for controlled production only when all boxes are satisfied:

- [ ] Dedicated Neon database verified with the runtime role.
- [ ] Migrations applied in order with checksums recorded.
- [ ] No `CRM_DATABASE_URL` in the chatbot environment.
- [ ] All secrets are unique, server-only, and stored in approved secret storage.
- [ ] `OPENAI_API_KEY` and `OPENAI_MODEL` configured together.
- [ ] OpenAI project billing, model access, limits, and budget confirmed.
- [ ] Governed knowledge facts reviewed by named owners.
- [ ] English, Roman Urdu, and Urdu tests pass.
- [ ] Restricted and conflict scenarios pass.
- [ ] Approved website agent deployed and rollback tested.
- [ ] Production widget uses the durable registration/consent/session contract.
- [ ] Exact website origins enforced.
- [ ] Firewall/rate-limit evidence recorded.
- [ ] Synthetic registration creates one pending CRM event.
- [ ] CRM receiver creates one New/Unassigned lead.
- [ ] Event replay creates no duplicate.
- [ ] CRM worker schedule is installed and verified.
- [ ] Monitoring and incident owners are active.
- [ ] Typecheck, tests, lint, build, and staging smoke pass.
- [ ] Tested deployment and rollback URLs recorded.
- [ ] No secrets or prospect PII appear in logs or browser bundles.

## 22. Operator handoff

When credentials are available, the operator should receive only:

- confirmation that the OpenAI key was added directly to secret storage;
- the approved model ID;
- environment scope;
- deployment ID;
- database verification result;
- test results;
- provider mode evidence;
- synthetic CRM event ID;
- rollback target.

Never include the raw key in the handoff record.

This runbook is the activation authority for the current repository. If runtime behavior changes, update this document in the same pull request as the code change.


