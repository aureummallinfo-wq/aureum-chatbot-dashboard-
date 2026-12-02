# Goal 04 - Server-Side Grounded Answer Service

**Status:** Ready for QA  
**Service version:** `aureum-answer-service-2026-11-28.v1`  
**Internal QA endpoint:** `POST /api/chat`  
**Core implementation:** `src/lib/ai/answer-service.ts`

## Implemented flow

1. Validate the customer message and channel on the server.
2. Retrieve approved, effective knowledge with a maximum of two facts.
3. Build the deterministic Goal 03 policy reply.
4. Send only approved factual answers to the optional model adapter.
5. Validate the model's structured response, policy rules, and numeric claims.
6. Fall back to the deterministic reply for timeouts, malformed output, provider errors, or unsupported claims.
7. Return a no-store envelope containing safe reply metadata and the non-raw retrieval fingerprint.

## Safety boundary

- Restricted requests and conflicted information never reach the language model.
- OpenAI credentials are read only in the Node.js API route.
- The provider request uses the Responses API with `store: false` and strict JSON Schema output.
- No model is enabled unless both `OPENAI_API_KEY` and `OPENAI_MODEL` are configured.
- Model output cannot change fact IDs, restriction IDs, conflict IDs, policy version, release ID, or lead action.
- New numeric claims and sensitive promises cause automatic deterministic fallback.
- Planned WhatsApp, Messenger, and Instagram requests are rejected until their channel state is activated.
- After Goal 05, `/api/chat` requires `X-Aureum-Internal-Key`; customer traffic uses the durable conversation-message endpoint.

## API request

```json
{
  "message": "What is the studio price?",
  "channel": "website",
  "offerHumanFollowUp": true
}
```

`channel` defaults to `website`. The message is limited to 2,000 characters.

## Automated evidence

- Deterministic operation without provider credentials.
- Model use only for approved factual retrieval.
- Model bypass for payment accounts and unsupported LDA/NOC claims.
- Rejection of unsupported numeric claims.
- Deterministic fallback on provider failure.
- Non-stored OpenAI request with strict structured output.
- Environment gate requiring both key and model.

## Remaining QA sign-off

- Install project dependencies when package-registry DNS is available.
- Run typecheck, unit tests, lint, and production build.
- Add the approved server-side OpenAI project key and explicit model name in staging.
- Confirm staging request limits and abuse controls before public traffic.
