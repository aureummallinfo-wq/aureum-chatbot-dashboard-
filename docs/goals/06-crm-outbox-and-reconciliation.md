# Goal 06 - Durable CRM Outbox and Reconciliation

**Status:** Ready for QA  
**Outbox version:** `aureum-crm-outbox-2026-11-28.v1`  
**Database migration:** `docs/sql/0002-crm-outbox.sql`  
**Worker:** `src/lib/crm/worker.ts`  
**Scheduled endpoint:** `GET /api/internal/crm-outbox/drain`  
**Operations endpoint:** `GET /api/internal/crm-outbox/status`

## Implemented delivery contract

- A validated `lead.registered` event is inserted in the same Postgres transaction as its conversation. A conversation cannot commit without its initial CRM outbox row.
- The event keeps the Goal 00 contract version, normalized phone identity, consent evidence, attribution, department recommendation, initial `new` lead state, and `unassigned` assignment state.
- The worker atomically claims up to 20 due rows with `FOR UPDATE SKIP LOCKED`; concurrent function invocations cannot claim the same active row.
- The CRM request body is the exact versioned event envelope. Delivery requires HTTPS and sends `Idempotency-Key`, `X-Aureum-Event-Id`, and `X-Aureum-Signature` headers.
- The signature is `sha256=<hex HMAC-SHA256>` over the exact UTF-8 JSON request body using `CRM_SYNC_SECRET`.
- A `2xx` response marks the event succeeded. The CRM receiver must treat a repeated idempotency key as the same operation and return a successful response after the original operation has already committed.
- HTTP 408, 425, 429, 5xx, timeouts, and network failures are retryable. Other 4xx responses move directly to `dead`.
- Retry delays after attempts 1-7 are 1 minute, 5 minutes, 15 minutes, 1 hour, 4 hours, 12 hours, and 24 hours. A retryable failure on attempt 8 moves to `dead`.
- A five-minute stale processing claim can be reclaimed after an interrupted function without consuming an additional attempt number. Each recorded attempt retains outcome, HTTP status, non-sensitive error code, duration, and timestamps.
- No CRM response body, registration details, phone, email, token, secret, or raw payload is written to application logs.

## Scheduling and reconciliation

`vercel.json` invokes the drain endpoint once per minute. The endpoint accepts only `Authorization: Bearer <CRON_SECRET>` and processes one bounded batch per invocation, with no in-process sleeps or recursive retries.

The status endpoint accepts only `Authorization: Bearer <CHATBOT_OPERATIONS_SECRET>` and returns PII-free counts for pending, processing, succeeded, and dead events, plus stale-processing count, oldest-pending timestamp, and at most 100 dead event IDs. Event IDs let operations reconcile with the CRM without exposing lead data.

The Postgres outbox remains the source of truth. A separate managed queue was not introduced in this goal because the durable database claim already provides transactional atomicity, recovery, and bounded concurrency without adding a beta service dependency. A future queue may wake workers, but it must not replace the outbox ledger.

## Automated evidence

- Full Goal 00 registration is normalized and staged with its session.
- The exact request body receives a deterministic HMAC signature and stable idempotency headers.
- Rate limits are retryable while ordinary client errors are terminal.
- Success, delayed retry, immediate dead-letter, and attempt-eight dead-letter paths are covered.
- Delivery acknowledgement failure leaves the processing claim recoverable instead of falsely recording a delivery failure.

## Remaining QA sign-off

- Provision the dedicated chatbot Postgres database and apply migrations 0001 and 0002 in order.
- Configure separate staging values for `CRM_SYNC_URL`, `CRM_SYNC_SECRET`, `CRON_SECRET`, and `CHATBOT_OPERATIONS_SECRET`.
- Confirm the CRM receiver verifies signatures using the raw request body and enforces the idempotency contract.
- Run typecheck, tests, lint, and production build once package-registry access is available.
- Exercise concurrent worker invocations, a forced timeout, a duplicate delivery, stale-claim recovery, and dead-event reconciliation against staging.
