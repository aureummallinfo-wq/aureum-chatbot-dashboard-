# Operational Monitoring

## Scope

The monitor evaluates the central website-chat runtime and CRM synchronization path. It does not inspect or store customer message text or registration details. WhatsApp, Messenger, and Instagram remain outside live monitoring until their adapters are activated.

## Protected endpoints

| Endpoint | Authorization | Purpose |
|---|---|---|
| `GET /api/internal/operations/status` | `CHATBOT_OPERATIONS_SECRET` bearer token | Read the current 15-minute snapshot, threshold alerts, and launch decision. |
| `GET /api/internal/operations/incidents?status=active` | `CHATBOT_OPERATIONS_SECRET` bearer token | List open and acknowledged incidents. |
| `PATCH /api/internal/operations/incidents/{incidentId}` | `CHATBOT_OPERATIONS_SECRET` bearer token | Acknowledge or resolve an incident with a named owner. |
| `GET /api/internal/operations/monitor` | `CRON_SECRET` bearer token | Evaluate thresholds, deduplicate incidents, and prune expired events. |
| `GET /api/internal/reliability/status` | `CHATBOT_OPERATIONS_SECRET` bearer token | Read database canary, telemetry deadline, capacity, provider circuit, and performance-budget state. |

All responses use `Cache-Control: no-store`. Secrets are never returned.

## Thresholds

| Signal | Warning / P3 | Critical / P2 | Sample rule |
|---|---:|---:|---|
| Public API 5xx rate | 2% | 5% | At least 20 requests in 15 minutes |
| Operation p95 | Operation-specific | Operation-specific | See `docs/reliability/PERFORMANCE_BUDGETS.md` |
| Deterministic model fallback | 20% | 50% | At least 10 completed answers |
| Stuck conversation turns | - | 1 or more | Turn processing longer than 2 minutes |
| CRM dead-letter events | - | 1 or more | Current outbox state |
| CRM stale processing claims | - | 1 or more | Claim older than 2 minutes |
| Oldest pending CRM event | 5 minutes | 10 minutes | Current outbox state |

Rate signals below their minimum sample are visible but do not open rate-based incidents. No-traffic windows produce an `observe` decision rather than a false healthy launch signal.

## Data policy

Operational events contain only operation name, HTTP method, status class, duration, outcome, and timestamp. They exclude customer content and identity, attribution, conversation tokens, request headers, IP addresses, model prompts, provider response bodies, database URLs, and secrets.

Raw operational events are retained for 30 days. Incidents and incident history are retained as the operational audit record and must not contain customer PII.

## Review cadence

- Automated monitor: every five minutes, including Fridays.
- Opening review: Saturday through Thursday at 11:15 AM PKT.
- Closing review: Saturday through Thursday at 7:30 PM PKT.
- Friday: automated monitoring continues; only P1/P2 alerts require the assigned on-call response.

The review response is evidence, not an automatic approval. A named reviewer must record the decision and any owner/follow-up in the operations log.
