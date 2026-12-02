# Reliability Recovery Drills

## AI provider failure

1. Route the staging model adapter to an approved failing stub or invalid non-production endpoint.
2. Confirm three failures open the circuit.
3. Confirm answers continue through deterministic grounded fallback.
4. Confirm further provider attempts fail fast while open.
5. Restore the dependency, wait for the reset window, and confirm one probe closes the circuit.
6. Verify no prompt, key, or provider response body appears in logs.

## Chatbot Database outage

1. Use staging provider controls to block the staging runtime credential or suspend the staging branch.
2. Confirm database-backed public operations return bounded 503 responses and no partial writes.
3. Confirm protected reliability status reports `unavailable` without a connection string or hostname.
4. Restore access and verify database identity before traffic resumes.
5. Reconcile turns and CRM outbox rows for duplicates or stuck claims.

## CRM receiver outage

1. Route only the staging CRM receiver to an approved failing stub.
2. Create synthetic staging registrations.
3. Confirm conversation commits succeed while outbox delivery schedules bounded retries.
4. Confirm stale claims recover and terminal attempts move to dead-letter.
5. Restore the receiver, reconcile events through the approved process, and verify idempotency prevents duplicate leads.

## Overload and recovery

1. Increase synthetic staging concurrency until the per-instance conversation queue is full.
2. Confirm excess work is rejected immediately with stable 503 and retry guidance.
3. Confirm accepted requests finish, queue depth returns to zero, and the runtime requires no restart.
4. Confirm database and CRM backlogs drain after load falls.

Every drill must record start/end time, deployment, owner, observed impact, recovery time, data-integrity checks, open incidents, and follow-up changes.
