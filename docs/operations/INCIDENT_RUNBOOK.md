# Incident Response Runbook

## Severity and response targets

| Severity | Meaning | Acknowledge target | Examples |
|---|---|---:|---|
| P1 | Customer safety, unauthorized disclosure, or complete platform outage | 5 minutes | Suspected secret/PII exposure, unsafe answer behavior at scale, total website-chat outage |
| P2 | Major degradation or durable lead-delivery risk | 15 minutes | High 5xx rate, stuck turns, CRM dead letters, stale delivery claims, critical latency |
| P3 | Degradation with safe fallback or limited impact | 4 business hours | Elevated latency or deterministic fallback rate |
| P4 | Low-risk defect or improvement item | Next scheduled review | Cosmetic monitoring discrepancy, non-urgent tuning |

## Required incident flow

1. **Detect:** confirm the incident fingerprint, first/last detection time, current snapshot, and affected operation.
2. **Acknowledge:** assign one named owner through the incident endpoint. Do not acknowledge without ownership.
3. **Contain:** keep `CHATBOT_SAFE_MODE=true`; pause traffic expansion. For unsafe replies or suspected disclosure, disable the affected public channel. For CRM delivery risk, stop manual retries until duplicate-safety is confirmed.
4. **Diagnose:** correlate release candidate, migration state, readiness, operational snapshot, CRM reconciliation, and provider status. Never paste secrets or customer content into incident notes.
5. **Mitigate:** prefer rollback to the recorded healthy Goal 07-or-later deployment when the current release introduced the failure. Do not reverse additive migrations or delete transcripts/outbox data.
6. **Verify:** require two healthy monitor windows, a successful readiness check, and a targeted safe synthetic test.
7. **Resolve:** record the named owner and a minimum ten-character resolution note. The audit event is append-only.
8. **Review:** complete a short post-incident review within two business days for every P1/P2 incident.

## Acknowledge example

```powershell
$body = @{ action = "acknowledge"; owner = "Operations Manager" } | ConvertTo-Json
Invoke-RestMethod -Method Patch `
  -Uri "$env:STAGING_BASE_URL/api/internal/operations/incidents/$incidentId" `
  -Headers @{ Authorization = "Bearer $env:STAGING_OPERATIONS_SECRET" } `
  -ContentType "application/json" `
  -Body $body
```

## Resolve example

```powershell
$body = @{
  action = "resolve"
  owner = "Operations Manager"
  resolution = "CRM receiver recovered; backlog reconciled and two monitor windows are healthy."
} | ConvertTo-Json
Invoke-RestMethod -Method Patch `
  -Uri "$env:STAGING_BASE_URL/api/internal/operations/incidents/$incidentId" `
  -Headers @{ Authorization = "Bearer $env:STAGING_OPERATIONS_SECRET" } `
  -ContentType "application/json" `
  -Body $body
```

Do not resolve an alert only because the current window is healthy. Confirm containment, recovery evidence, and any required reconciliation first.
