# Goal 21 — Omnichannel Analytics and Cost

## Outcome

Measure the customer journey, release quality, platform capacity, and verified cost without exposing customer conversations or fabricating unavailable business metrics.

## Implemented aggregate boundary

The protected overview supports 7, 30, and 90-day windows and reports:

- conversation starts and registrations;
- callback and site-visit requests;
- successful CRM registration delivery;
- assistant reply modes: model, deterministic, and deterministic fallback;
- operation volume, conversation-turn p95, peak hourly starts, and active sessions;
- channel-level conversations and message counts;
- agent-version and channel comparison;
- configured conversation-turn and model concurrency limits.

Every SQL projection aggregates inside the server-only data layer. Message content, contact fields, raw conversation identifiers, session credentials, and CRM payloads are excluded.

## Honest availability rules

- Qualification is unavailable until a typed, idempotent qualification outcome event exists.
- Total cost and cost per outcome are unavailable until usage records and provider pricing share a versioned ledger.
- No token price, audio price, exchange rate, lead value, or ROI may be inferred in the UI.
- Inactive channels remain `planned`; zero observed volume must not imply activation.
- Configured concurrency is a limit, not observed capacity proof.

## Authority

| Surface | Authority | Data |
|---|---|---|
| `/analytics` activation shell | None | Static contract and sanitized readiness only |
| Analytics overview API | Named principal with `analytics.read` | Aggregated operational evidence only |
| CRM | CRM system | Lead assignment, pipeline, sales tasks, visits, and outcomes |
| Future usage ledger | Versioned server writer | Provider/model/tool/retrieval usage and verified PKR microunits |

## Remaining activation gates

1. Connect approved browser identity to named Studio principals.
2. Apply the verified database boundary and existing migrations in staging.
3. Install a typed qualification/outcome event with CRM reconciliation.
4. Install an append-only usage ledger without prompt, response, or contact content.
5. Approve provider pricing versions and exchange-rate handling where required.
6. Backfill no cost values unless source evidence and pricing version are retained.
7. Validate aggregate queries against controlled non-production data.
8. Complete responsive, keyboard, screen-reader, and data-export review.

## Local verification

```powershell
npm run typecheck
npm run lint
npm run test:analytics
npm test
npm run build
```

Local aggregate readiness does not authorize production customer-data access.
