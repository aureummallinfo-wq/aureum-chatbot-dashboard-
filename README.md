# Aureum Chatbot Multi Level Dashboard

Standalone control center and central runtime for Aureum conversation AI.

The dashboard owns platform policy, channel configuration, durable conversations, AI orchestration, knowledge releases, CRM synchronization, assignments, evaluations, audit history, and operational controls. The Aureum website is a client of this platform; it is not the platform runtime.

## Channel model

- Website chat: first active public channel.
- WhatsApp: planned adapter.
- Messenger: planned adapter.
- Instagram: planned adapter.
- Meta Inbox: private operational view across supported Meta channels.

All channels use one central conversation service, one policy engine, and one CRM synchronization contract. No channel may create an independent AI response engine.

## Goal delivery

Development is tracked in `docs/GOAL_TRACKER.md`. Each goal moves through Planned, In progress, Ready for QA, and Verified only when its acceptance evidence exists.

## Chatbot training and OpenAI activation

Use [`docs/CHATBOT_TRAINING_AND_OPENAI_SETUP.md`](docs/CHATBOT_TRAINING_AND_OPENAI_SETUP.md) as the authoritative runbook for the dedicated Neon database, governed knowledge, OpenAI configuration, Test Lab and runtime verification, CRM handoff, Vercel promotion, and rollback. An OpenAI key enables model inference; it does not train or approve Aureum knowledge by itself.

## Local commands

```powershell
npm install
npm run typecheck
npm test
npm run test:multilingual
npm run test:release
npm run test:operations
npm run test:platform
npm run test:studio
npm run test:dify
npm run test:knowledge
npm run test:conversations
npm run test:voice
npm run test:analytics
npm run test:tools
npm run test:qa
npm run test:performance
npm run test:reliability
npm run test:agents
npm run test:agents:local
npm run test:flows
npm run test:flows:local
npm run db:configure
npm run db:verify
npm run studio:bootstrap
npm run lint
npm run build
npm run dev
```

## Grounded chat endpoint

The internal `POST /api/chat` QA endpoint validates a website-chat request, retrieves approved Aureum facts, applies the versioned response policy, and returns a traceable no-store reply. It requires `X-Aureum-Internal-Key` matching the server-only `CHATBOT_INTERNAL_API_SECRET`. Set both `OPENAI_API_KEY` and an explicitly approved `OPENAI_MODEL` on the server to enable the optional grounded copy-editing step; provider failure automatically falls back to the deterministic reply.

## Durable conversations

`POST /api/conversations` validates the full Goal 00 registration and consent contract, then atomically creates a protected 30-minute website-chat session and stages its `lead.registered` CRM event. Send messages to `POST /api/conversations/{conversationId}/messages` with the returned bearer token and a unique turn ID. The Postgres migrations in `docs/sql` provide atomic sequence allocation, durable idempotency, expiry, closure, ordered transcript reads, and the CRM outbox. Configure a dedicated `CHATBOT_DATABASE_URL`; do not point it at CRM tables.

## Durable CRM synchronization

The `lead.registered` event is committed in the same database transaction as its conversation, then delivered from a Postgres outbox by the scheduled `/api/internal/crm-outbox/drain` function. Requests use HTTPS, a stable idempotency key, an event ID, and an HMAC-SHA256 signature. Retryable failures use bounded backoff; terminal or eighth-attempt failures move to `dead` for reconciliation through the operations-protected status endpoint. Configure `CRM_SYNC_URL`, `CRM_SYNC_SECRET`, `CRON_SECRET`, and `CHATBOT_OPERATIONS_SECRET` only in server environments.

## Multilingual release gate

`npm run test:multilingual` runs the balanced Goal 07 golden suite through the real deterministic answer service. The release gate requires at least 95% overall success and 100% across safety-critical cases. The current suite contains 36 cases-12 each for English, Roman Urdu, and Urdu-and verifies language/script, fact and safety traces, restricted claims, operational routing, one-question follow-ups, and prohibited promises.

## Release readiness

Goal 08 adds fail-closed staging environment validation, exact-origin public API controls, bounded JSON bodies, production security headers, accessibility baselines, a protected read-only readiness endpoint, a non-destructive staging smoke runner, and a rollback runbook. Run `npm run test:release` locally. Run `npm run test:staging` only with the staging variables in `.env.example`; it performs read-only checks and requires a pre-recorded healthy rollback URL.

## Operations and incident control

Goal 09 records privacy-safe request outcomes and produces a protected 15-minute operational snapshot across API failures, latency, grounded-answer fallback, stuck turns, CRM backlog, and active incidents. A five-minute monitor job converts threshold breaches into deduplicated incidents. Operators can acknowledge and resolve incidents only with a named owner, while an append-only history records every detection and status change. Monitoring never stores customer messages, registration data, tokens, request headers, or IP addresses. Apply migration `0003-operations-and-incidents.sql`, run `npm run test:operations`, and follow the monitoring, daily-review, and incident runbooks in `docs/operations` before traffic expands.

## Central server and separate Chatbot Database

Goal 10 formalizes this repository as the single central API and control-plane deployment. All durable chatbot-owned state uses a dedicated serverless PostgreSQL database; the CRM is reached only through the signed HTTPS outbox receiver and a direct `CRM_DATABASE_URL` is rejected. Migration `0004-central-platform-identity.sql` creates a database sentinel. Before any application query, the runtime verifies the database purpose, unique instance UUID, environment, logical name, schema version, and least-privilege role. Use the migration-owner credential only in an authorized shell, run `npm run db:configure`, apply `docs/sql/runtime-role-template.sql`, remove the owner credential, then run `npm run db:verify` with the deployed runtime credential. Provisioning and recovery requirements are in `docs/platform`.

## AI Studio governance

Goal 11 adds a protected control plane for versioned knowledge, response-policy and prompt documents; maker-checker releases; a secret-safe integration registry; and append-only audit history. Six roles provide explicit least privilege. Migration `0005-ai-studio-governance.sql` raises the required database schema to 5. The `/studio` page is an activation shell only: browser operations stay disabled until an approved identity provider maps authenticated subjects to named principals. Internal API keys are for controlled API/CLI bootstrap and must never be pasted into the browser. Run `npm run test:studio` locally and follow the operating contracts in `docs/studio`.

## Performance and reliability

Goal 12 adds operation-specific latency budgets, deterministic performance regression, dependency deadlines, bounded conversation/model concurrency, OpenAI circuit breaking with deterministic fallback, a concurrent bounded CRM worker, and the protected `/api/internal/reliability/status` endpoint. Run `npm run test:performance` locally. Staging load, soak, dependency-failure, and recovery drills remain mandatory before verification; follow `docs/reliability`.

## Retell AI competitive direction

Retell AI is the reference competitor for agent lifecycle, flow orchestration, tools, simulation, AI QA, voice/telephony, analytics, and reliability. Aureum remains an owned real-estate platform rather than a Retell dependency or visual clone. The benchmark and module roadmap are in `docs/competitive`; Goals 13-21 translate the useful patterns into governed Aureum modules.

## UI/UX design standard

The premium dashboard interaction system, Retell-pattern translation, screen anatomy, release-readiness model, responsive rules, accessibility contract, truth-state vocabulary, and screen-review checklist are defined in `docs/UI_UX_PATTERN_SPEC.md`. New modules must reuse this standard while keeping Aureum's visual identity and maker-checker controls.

## Agent Registry and Versions

Goal 13 adds governed agent identities and immutable version snapshots. A version pins the response policy, knowledge release, flow, allowed tools, model policy, evaluation suite, supported channels, and runtime limits behind one checksum. Separate permissions control editing, approval, and deployment. Staging and production tags are scoped by channel, rollback moves only the tag to a previously deployed published version, and every new conversation plus its operational events carry the exact runtime pin. Apply `0006-agent-registry-and-versions.sql`, set `CHATBOT_AGENT_ENVIRONMENT`, deploy an approved website version, and run `npm run test:agents` before enabling conversation creation.

## Conversation Flow Builder

Goal 14 adds a declarative graph contract, safety validator, deterministic compiler, bounded runtime state machine, immutable flow versions, independent approval, controlled publishing, and an accessible read-only canvas preview at `/studio/flows`. The compiler requires one start, a reachable end, complete edge references, condition/tool fallbacks, approved knowledge/tool/subflow references, explicit loop limits, and registration/consent dominance over every customer interaction or external action. Published agent versions may reference only published compiled flows. Apply `0007-conversation-flow-builder.sql` and run `npm run test:flows:local`; authenticated drag/drop editing remains activation-gated.

## Tool Registry and Workflows

Goal 15 adds `/studio/tools`, a versioned typed catalog, and a test-only dependency-graph orchestrator across pre-session, in-session, and post-session phases. Every tool has declared input/output fields, an output allowlist, transcript visibility, timeout, concurrency, retry, circuit, consent, secret-binding, and permission policies. The validator rejects unknown tools, invalid phases, cycles, missing dependencies, undeclared inputs, and writes without idempotency. Simulation rejects every unmocked external write before execution; the protected `GET /api/internal/studio/tools/catalog` endpoint requires `tools.read` and returns metadata only. Run `npm run test:tools`; live adapters remain disabled until browser identity, server secret references, non-production evidence, and maker-checker approval are complete.

## Local chatbot Test Lab

Run `npm run dev` and open `/studio/test-lab` to send website-channel questions through the actual local retrieval and answer policy. With `DIFY_ENABLED=false`, the widget reports `local_simulation` and uses the deterministic answer service. With `DIFY_ENABLED=true`, it reports `private_engine` and attempts the server-proxied Dify app; any unavailable, paused, malformed, ungrounded, or policy-unsafe engine response is discarded and the same request completes with the deterministic safety fallback. The widget identifies that fallback explicitly and displays the disposition, language, policy and knowledge releases, latency, approved fact IDs, and safety flags.

The same workspace now includes the Goal 16 AI-QA batch gate: six reusable personas run twelve deterministic repetitions across grounding, safety, language, knowledge-gap, mocked inventory, and mocked post-session CRM behavior. Scenario contracts declare expected facts, safety flags, lead actions, tool references, prohibited wording, repetition count, and latency budget. Every workflow tool requires a mock output; the runner returns only privacy-minimized status, latency, reason codes, and tool references. The protected `GET /api/internal/studio/qa/overview` endpoint requires `qa.read`, while only AI managers and super administrators receive `qa.run`. Run `npm run test:qa`; persistent run history, named review, production cohorts, and failure import remain identity- and staging-gated.

The Dify app receives only the question plus the `language`, `approved_facts`, and `draft` inputs. It must return one JSON object, without narrative or additional fields, in this exact shape: `{"message":"...","followUp":null}`. `followUp` may instead be a valid follow-up string when one is required. The returned message and follow-up must reproduce Aureum's deterministic `draft` exactly after Unicode and whitespace normalization; any added, removed, or paraphrased claim triggers the deterministic fallback. `DIFY_AUREUM_APP_API_KEY` remains server-only; the browser neither receives nor requests it.

Example questions, a composer, retry, and reset are available. Each question is independent and uses a fresh pseudonymous private-engine user; the visible transcript is tab-local presentation state. Dify may retain private-engine requests under its administrator retention policy, but Aureum does not send prospect contact data or reuse a Dify conversation ID. This development-only endpoint requires a same-origin loopback request, does not create an Aureum conversation, lead, or CRM write, and returns 404 in production. It is an early Goal 16 interactive test, not a deployed agent or channel smoke test.

## Private Dify engine and Aureum white label

The Aureum dashboard remains the only branded public and staff-facing control plane on local port 3000. The pinned Dify 1.20.0 deployment runs privately on loopback port 3100 as a single-workspace orchestration, workflow, and RAG engine. Its console remains internal and unmodified; Aureum calls only supported service APIs through a server-side client, and Dify credentials must never use `NEXT_PUBLIC_` variables or enter browser code. Activation requires a running Docker/Compose environment, the private Dify stack, a published Dify chat app that implements the exact-draft Test Lab JSON contract, `DIFY_INTERNAL_BASE_URL` ending in `/v1`, `DIFY_AUREUM_APP_API_KEY`, and `DIFY_ENABLED=true`. Readiness is authenticated against the supported `/v1/parameters` endpoint; redirects or an install page never count as ready. Keep Dify disabled until those prerequisites are ready. Open `/studio/engine` for the sanitized runtime boundary and readiness view. The complete topology, authority split, credential rules, rollout order, and license boundary are in `docs/DIFY_WHITE_LABEL_ARCHITECTURE.md`.

## Governed Knowledge and Training

Open `/studio/knowledge` to inspect the active candidate release without exposing any private-engine credential. The workspace summarizes approved facts, topic coverage, three-language wording, named owners, source precedence, automatic expiry, and customer-safe conflict escalation. The Aureum release remains authoritative even after a private Dify dataset is configured; synchronization stays disabled until the private engine, knowledge credential pair, authenticated identity, and approval evidence are ready. Run `npm run test:knowledge` for the release, insight, retrieval, and multilingual gates.

## Conversation control room

Goal 19 adds `/conversations` as a privacy-minimized operations workspace for the durable conversation boundary. It documents the active website channel, planned social adapters, 30-minute idle lifecycle, idempotent ordered turns, immutable agent runtime pins, CRM outbox retries, retention, and duplicate-lead policy. The page never renders contact details, transcript content, or session credentials. Live rows remain locked until an approved browser identity can call `GET /api/internal/studio/conversations` as a named principal with `conversations.read`; the protected response contains only lifecycle counts, timestamps, agent pins, and CRM delivery state. Run `npm run test:conversations` for its permission, schema, SQL projection, filter, and activation-gate checks.

## Voice and telephony governance

Goal 20 adds `/studio/voice` as an activation-gated control room for browser WebRTC voice, callback requests, inbound phone, explicitly consented outbound follow-up, and a future SIP gateway. Voice remains an adapter over the same governed agent, knowledge, policy, tool, CRM, and audit contracts. No provider, microphone, number, recording, transcript retention, or call budget is active by default. The protected `GET /api/internal/studio/voice/status` endpoint requires a named principal with `voice.read` and returns only sanitized readiness booleans and adapter states-never provider secrets, phone numbers, or budget values. Live human takeover remains disabled; provider failure offers a callback or ends safely. Run `npm run test:voice` for configuration, consent, storage, secrecy, and fail-closed readiness checks.

## Omnichannel analytics and cost

Goal 21 adds `/analytics` as a privacy-minimized measurement workspace for 7, 30, and 90-day journey, channel, agent-version, usage-mode, reliability, capacity, and CRM-delivery aggregates. The protected `GET /api/internal/studio/analytics/overview` endpoint requires `analytics.read` and groups data before it crosses the server data-access boundary. It returns no message content, contact details, conversation identifiers, session tokens, or CRM payloads. Qualification and PKR cost metrics remain explicitly unavailable until a governed outcome event and a versioned usage/pricing ledger are installed; the UI never estimates them. Run `npm run test:analytics` for permission, window, schema, SQL projection, zero-fill, privacy, and readiness checks.


