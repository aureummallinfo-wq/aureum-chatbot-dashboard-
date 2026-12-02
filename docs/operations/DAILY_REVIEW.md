# Daily Operational Review

Record this review at opening and closing on active sales days. Keep the evidence in the approved operations log; do not add customer data.

## Checklist

1. Retrieve `/api/internal/release-readiness`; it must report the intended release candidate and database connectivity.
2. Retrieve `/api/internal/operations/status`; record its generated time and decision.
3. Review every open or acknowledged P1/P2 incident and its named owner.
4. Check CRM pending age, stale processing, and dead-letter counts against reconciliation.
5. Check request 5xx rate, slowest p95 operation, stuck turns, and provider fallback rate.
6. Confirm `CHATBOT_SAFE_MODE=true` and only the website channel is active.
7. Review any knowledge, response-policy, model, origin, CRM, database, or deployment change since the prior review.
8. Record one decision: `proceed`, `watch`, `observe`, or `hold`.

## Review record

| Field | Required value |
|---|---|
| Review timestamp | ISO timestamp and PKT display time |
| Reviewer | Named person |
| Release candidate | Exact version from readiness |
| Monitor decision | `proceed`, `watch`, `observe`, or `hold` |
| Active P1/P2 incidents | IDs and owners, or `none` |
| CRM reconciliation | Pending, oldest age, stale, dead |
| Request health | Total, 5xx rate, slowest p95 |
| Change since prior review | Change reference or `none` |
| Final decision | Continue controlled traffic, hold expansion, or rollback |
| Follow-up | Named owner and deadline, or `none` |

Traffic must not expand on an `observe` or `hold` decision. A `watch` decision requires a named owner and review time. Only `proceed` permits the existing controlled traffic level to continue; it does not independently authorize a production launch.
