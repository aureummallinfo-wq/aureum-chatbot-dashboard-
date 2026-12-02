# Goal 05 - Durable Sessions and Ordered Transcripts

**Status:** Ready for QA  
**Contract version:** `aureum-session-contract-2026-11-28.v1`  
**Database migration:** `docs/sql/0001-conversations-and-transcripts.sql`  
**Session service:** `src/lib/sessions/service.ts`  
**Database adapter:** `src/lib/sessions/neon-store.ts`

## Implemented session contract

- Separate chatbot Postgres tables for conversations, turns, and transcript messages.
- Opaque 256-bit session bearer tokens; only SHA-256 hashes are stored.
- Thirty-minute idle expiry with explicit active, expired, and closed states.
- Atomic, strictly increasing message sequence numbers per conversation.
- Client-generated turn IDs for idempotency.
- A durable processing claim prevents a retry from writing a duplicate user message.
- Completed retries replay the stored answer and do not call the model again.
- A stale 60-second processing claim can be reclaimed after an interrupted function invocation.
- A partial unique index permits only one processing turn per conversation, preventing interleaved customer/assistant turns.
- Transcript reads require the session bearer token and always return ascending sequence order.
- Conversation closure is idempotent and retains transcript history under the platform retention contract.

## HTTP flow

1. `POST /api/conversations` validates the full Goal 00 registration and consent payload, atomically creates an active website conversation plus its Goal 06 CRM outbox event, and returns the conversation ID, expiry, one-time session token, and pending CRM event ID.
2. `POST /api/conversations/{conversationId}/messages` accepts a unique `turnId` and customer message using `Authorization: Bearer <sessionToken>`.
3. The database claims and stores the user turn before the grounded answer service runs.
4. The assistant answer and complete Goal 04 envelope are stored atomically with the next sequence number.
5. `GET` on the message endpoint reads the protected transcript; `DELETE` closes the conversation.

The earlier stateless `POST /api/chat` route is restricted to authorized internal QA through `CHATBOT_INTERNAL_API_SECRET`. Website customers must use the durable conversation flow.

## Database safety

- The Next.js function remains stateless; sessions are never stored in process memory or the local filesystem.
- `CHATBOT_DATABASE_URL` is initialized lazily so a missing build-time environment variable does not crash `next build`.
- The database functions lock only one conversation or turn while allocating sequence numbers.
- The model call occurs outside a database transaction; the durable turn claim prevents duplicate transcript writes.
- Messages use `ON DELETE RESTRICT` relationships so operational cleanup cannot silently erase transcript history.

## Automated evidence

- Token hashing and 30-minute expiry.
- User/assistant ordering as sequences 1 and 2.
- Completed-turn replay without a second model call.
- Protected transcript access.
- Expired-session rejection.
- Registration normalization and exact pending CRM lead envelope.

## Remaining QA sign-off

- Install dependencies when registry DNS is available.
- Provision the dedicated chatbot Neon database; do not reuse CRM tables.
- Apply the migration in staging and record its checksum.
- Run typecheck, tests, lint, and production build.
- Exercise concurrent duplicate-turn requests against staging Postgres.
