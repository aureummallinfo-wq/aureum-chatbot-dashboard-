# Performance Budgets

Budgets are release and incident thresholds, not marketing guarantees. They apply to the 15-minute operational window after a representative request sample exists.

| Operation | Warning p95 | Critical p95 | Notes |
|---|---:|---:|---|
| Internal grounded answer | 4,000 ms | 8,000 ms | Includes optional model generation |
| Conversation creation | 1,000 ms | 2,500 ms | Includes atomic conversation and CRM-outbox write |
| Conversation turn | 4,000 ms | 8,000 ms | Includes retrieval, optional model, and durable completion |
| Transcript read | 1,000 ms | 2,500 ms | Maximum 100 messages per page |
| Conversation close | 1,000 ms | 2,500 ms | Idempotent close operation |
| CRM outbox drain | 15,000 ms | 30,000 ms | Twelve events, four-way delivery concurrency |

## Dependency limits

| Dependency/control | Limit |
|---|---:|
| Deterministic local answer p95 | 100 ms |
| OpenAI request timeout | 8,000 ms |
| CRM delivery timeout | 10,000 ms |
| Database reliability canary | 2,000 ms |
| Telemetry snapshot | 3,000 ms |
| Conversation turns per warm instance | 20 active + 20 queued |
| Model calls per warm instance | 8 active + 16 queued |
| Model circuit | Opens after 3 consecutive failures for 30 seconds |

## Measurement rules

- Use percentiles, not averages alone.
- Break down results by operation, agent version, language, and channel.
- Record request rate, concurrency, payload distribution, deployment ID, server/database region, and test duration.
- Exclude deliberate client-validation failures from server-error rate, but keep them visible.
- Do not mix cold-start and warm-runtime evidence without labeling both.
- A local benchmark validates code regressions only; it cannot establish serverless or database capacity.
