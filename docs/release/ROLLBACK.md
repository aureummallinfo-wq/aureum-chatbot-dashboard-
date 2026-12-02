# Production Rollback Runbook

## Preconditions

Before promotion, record a healthy previous production deployment as the rollback target. The target must be Goal 07 or later so it retains the Goal 06 CRM outbox worker and understands migrations 0001 and 0002.

Do not use a preview deployment as the rollback target. Do not copy or print credentials while inspecting deployments.

## Trigger conditions

Rollback immediately for any of these conditions after promotion:

- Registration, message, transcript, or CRM synchronization errors exceed the agreed release threshold.
- Security headers disappear, protected endpoints accept unauthorized requests, or allowed-origin enforcement fails.
- A multilingual safety-critical evaluation fails.
- The release-readiness endpoint reports an invalid environment or unreachable database.
- Duplicate CRM leads, lost outbox events, transcript ordering failure, or PII-bearing logs are observed.

## Application rollback

1. Stop further promotion work and record the candidate deployment ID and incident start time.
2. Verify the stored rollback URL still returns a healthy dashboard and public health response.
3. Run `vercel rollback <rollback-deployment-url-or-id>` in the confirmed Aureum team/project context.
4. Verify the production domain now resolves to the recorded rollback deployment.
5. Run the read-only portions of `npm run test:staging` against production.
6. Confirm CRM reconciliation counts are stable and no outbox events were lost.

Vercel rollback disables automatic production assignment. After the incident is contained, explicitly promote an approved deployment to restore the normal assignment flow.

## Database handling

- Do not reverse migrations 0001, 0002, 0003, or 0004 during an application incident. All are additive; an older rollback target safely leaves newer operations and identity tables unused.
- Do not delete conversation, transcript, outbox, delivery-attempt, operational-event, incident, or incident-history rows.
- Pause the cron only if repeated delivery is causing harm; pending rows remain durable for later recovery.
- Use event and idempotency IDs to reconcile the CRM. Never replay by manually copying lead data.

## Recovery

- Preserve logs and PII-free identifiers for the incident record.
- A rollback to a Goal 07/08 build disables Goal 09 event capture and scheduled incident creation; maintain manual readiness and CRM checks until Goal 09 is restored.
- A rollback before Goal 10 also disables database identity enforcement and topology reporting; independently confirm the runtime URL still targets the dedicated Chatbot Database and keep the migration-owner credential absent.
- Fix forward on a new staged production deployment.
- Repeat all Goal 08 gates, including the synthetic end-to-end CRM test and accessibility scan.
- Promote only the exact tested build after an authorized approver signs the new evidence record.
