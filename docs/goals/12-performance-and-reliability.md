# Goal 12 - Performance and Reliability

**Status:** In progress  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal12.v1`  
**Reliability contract:** `aureum-reliability-2026-11-30.v1`  
**Protected endpoint:** `GET /api/internal/reliability/status`

## Implemented locally

- Per-operation p95 warning and critical budgets connected to the operational incident monitor.
- Reproducible deterministic-answer performance gate using all 36 multilingual cases across ten rounds.
- OpenAI hard timeout reduced to eight seconds with deterministic approved-answer fallback.
- OpenAI warm-instance circuit breaker after three consecutive failures, a 30-second recovery window, and one half-open probe.
- Model bulkhead limited to eight active and sixteen queued generations per warm instance.
- Conversation-turn bulkhead limited to twenty active and twenty queued requests per warm instance; excess load receives HTTP 503 with `Retry-After: 2`.
- CRM worker changed from a potentially long sequential batch to twelve claimed events with four-way bounded concurrency.
- Explicit route duration declarations for chat, conversation creation/turns, CRM drain, and reliability diagnostics.
- Protected reliability status with database canary, telemetry deadline, live capacity snapshots, provider circuit state, and current latency breaches.
- Sixteen-check read-only staging smoke suite including the protected reliability endpoint plus Agent Registry and Flow Builder authentication boundaries.
- Retell AI benchmark used to define later agent, flow, testing, voice, and analytics modules.

## Local evidence

- TypeScript syntax: 78 files passed.
- JavaScript syntax: 6 scripts passed.
- TypeScript/TSX isolated transpilation: 81 files passed.
- Deterministic performance: 360 samples, p50 2.548 ms, p95 5.348 ms, p99 17.227 ms, max 49.647 ms against a 100 ms p95 budget.
- Multilingual regression remains 36/36, including 21/21 safety-critical cases.

These timings are development-machine evidence, not production capacity evidence.

## Gate state

Goal 12 remains In progress until the following external evidence exists:

- Installed dependency semantic typecheck, full Vitest, ESLint, and production build.
- Staging load test at expected and two-times peak request rates using synthetic data only.
- Thirty-minute soak with stable memory, database latency, error rate, and CRM backlog.
- Provider timeout/circuit-open/recovery drill with deterministic replies observed throughout.
- Database outage and recovery drill proving fail-closed HTTP responses and no duplicate writes.
- CRM receiver outage drill proving bounded retries, dead-letter behavior, and reconciliation.
- Serverless scale-out check confirming bulkheads, idempotency, and database capacity remain safe across instances.
- Sixteen-check staging smoke result with no critical performance-budget breach.
- Named reviewer approval of measured capacity, recovery time, rollback target, and launch ceiling.

No load was generated against staging or production by this local implementation.
