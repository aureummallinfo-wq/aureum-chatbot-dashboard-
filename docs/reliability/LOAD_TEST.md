# Staging Load and Soak Test

Run only against an identified staging deployment and dedicated staging database. Use synthetic identities clearly marked as test data. Keep CRM delivery pointed at an approved staging receiver.

## Workload

1. Warm the deployment with read-only health and reliability requests.
2. Run expected peak for ten minutes.
3. Run two-times expected peak for five minutes to confirm graceful overload behavior.
4. Return to expected peak for fifteen minutes to confirm recovery.
5. Continue a thirty-minute soak at normal controlled-launch volume.

Use a representative mix:

- 15% conversation creation;
- 55% conversation turns across English, Roman Urdu, and Urdu;
- 20% transcript pagination;
- 5% close requests;
- 5% protected read-only operational checks.

Do not reuse turn IDs except in the explicit idempotency scenario. Do not use real customer data, real phone numbers, or live sales-team callbacks.

## Pass criteria

- No critical p95 breach.
- HTTP 5xx below 2% at expected peak.
- At two-times peak, overload is bounded and returns stable 503 plus `Retry-After`; the process must not crash or hang.
- No duplicate conversations, messages, turns, CRM events, or leads.
- No stuck turns after the claim timeout.
- CRM pending age returns below five minutes after load falls.
- Database canary stays below two seconds.
- Memory and database connection behavior stabilize during soak.
- Multilingual and safety regression remains unchanged after the tested build.

Attach the load script, raw results, percentile report, operational snapshot, incident list, deployment ID, database identity, and reviewer to the release record.
