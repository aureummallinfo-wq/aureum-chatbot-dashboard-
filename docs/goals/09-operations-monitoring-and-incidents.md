# Goal 09 - Operations Monitoring, Reviews, and Incidents

**Status:** In progress  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal09.v1`  
**Operations contract:** `aureum-operations-2026-11-30.v1`  
**Status endpoint:** `GET /api/internal/operations/status`  
**Monitor endpoint:** `GET /api/internal/operations/monitor`  
**Incident endpoints:** `GET /api/internal/operations/incidents` and `PATCH /api/internal/operations/incidents/{incidentId}`

## Implemented locally

- Privacy-safe operational events for chat, conversation, transcript, closure, and CRM-drain requests.
- No message text, registration data, phone, email, bearer token, internal secret, or IP address is stored in monitoring events.
- Fifteen-minute snapshots for request volume, 5xx rate, per-operation p95 latency, answer-provider fallback, active sessions, stuck turns, CRM backlog, dead letters, and active incidents.
- Deterministic warning and critical thresholds with minimum sample sizes for rate-based alerts.
- Five-minute scheduled monitor execution with alert fingerprinting and incident deduplication.
- Durable incident acknowledgement and resolution with named owner, resolution note, and append-only incident history.
- Thirty-day operational-event retention enforced by the monitor job.
- Protected read-only operational review output that returns `proceed`, `watch`, `observe`, or `hold`.
- Additive migration `0003-operations-and-incidents.sql`, deterministic unit tests, and operating runbooks.

## Gate state

The software foundation can be reviewed locally, but Goal 09 cannot be marked Ready for QA or Verified until the process is operating in staging. Required external evidence:

- Apply migration 0003 to the dedicated staging Chatbot Database.
- Run the installed-toolchain typecheck, full Vitest suite, lint, and production build.
- Confirm the five-minute monitor schedule executes successfully for at least 24 hours.
- Name the primary and backup operations owners and connect an approved notification destination.
- Record one synthetic P2 drill from threshold breach through acknowledgement, mitigation, resolution, and review.
- Complete two daily reviews with reviewer, decision, follow-up owner, and timestamps.
- Confirm event retention pruning and incident audit history against staging Postgres.
- Observe representative controlled traffic before approving traffic expansion.

Goal 09 must be operating before controlled public traffic expands.
