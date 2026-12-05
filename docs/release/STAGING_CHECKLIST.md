# Staging Release Checklist

This checklist is a blocking release gate. Do not promote the deployment if any item is missing, skipped, or failed.

## 1. Target identity

- Record the Vercel team, project, exact commit, staged production deployment URL, and current production deployment URL.
- Confirm the staged URL is a production build created with `--prod --skip-domain`, not a preview build.
- Set `STAGING_ROLLBACK_URL` to the healthy previous Goal 07-or-later production deployment. It must include the Goal 06 CRM outbox worker.
- Confirm the candidate and rollback URLs belong to the intended Aureum project before testing.

## 2. Configuration

- Configure all server variables listed in `.env.example` for the staging/production environment.
- Use separate values of at least 32 characters for internal API, operations, cron, and CRM signing secrets.
- Keep `CHATBOT_SAFE_MODE=true` and `CHATBOT_ACTIVE_CHANNELS=website`.
- Set `CHATBOT_ALLOWED_ORIGINS` to exact HTTPS website origins only.
- Apply every migration listed in `docs/sql/README.md` to the dedicated Chatbot Database in numeric order (currently 0001-0013) with the migration owner and verify the documented checksums.
- Configure the database identity, apply the runtime-role grants, remove the migration-owner credential, and run `npm run db:verify` with the runtime credential.
- Confirm the central server environment contains no `CRM_DATABASE_URL` and the CRM remains reachable only through the signed HTTPS receiver.
- Ensure the CRM receiver validates the HMAC over the raw body and treats duplicate idempotency keys as success.

## 3. Automated gates

Run on the reviewed candidate source:

```powershell
npm run typecheck
npm test
npm run lint
npm run build
npm run test:multilingual
npm run test:release
npm run test:performance
npm run test:reliability
npm run test:staging
```

The smoke runner is read-only. It checks the dashboard, security headers, public health, unauthorized internal access, the unauthenticated Studio boundary, invalid public payload handling, CORS, release readiness, central platform topology, CRM reconciliation shape, operational snapshot, protected reliability status, active-incident list, and rollback-target reachability. It does not create a conversation, write a lead, drain the CRM queue, change an incident, change Studio data, or modify database identity.

Before enabling interactive Studio controls, verify hosted identity-provider sessions, named-principal mapping, MFA policy, two-person release approval, bootstrap-key revocation, integration secret isolation, and immutable audit behavior.

## 4. Browser accessibility and security

- Test desktop at 1440 x 900 and mobile at 390 x 844.
- Complete keyboard-only navigation; confirm the skip link, visible focus, and logical focus order.
- Run axe or an equivalent WCAG 2.2 AA scanner with zero critical or serious findings.
- Run Lighthouse accessibility with a minimum score of 95.
- Check 200% zoom, 320 CSS-pixel reflow, reduced motion, and Windows High Contrast mode.
- Confirm the browser console has no uncaught errors and no secret, token, registration, email, or phone data.
- Confirm the Content Security Policy has no production `unsafe-eval`, framing is denied, and `X-Powered-By` is absent.
- Configure a Vercel Firewall rate limit for public conversation creation and message POST routes; record the rule ID and tested 429 behavior.

## 5. Data-flow checks

- Submit one approved synthetic staging registration clearly labelled as test data.
- Confirm one conversation, one pending/succeeded outbox event, and one CRM lead with the same event/idempotency identity.
- Retry the same CRM event and confirm no duplicate lead is created.
- Send one English, Roman Urdu, and Urdu message and verify ordered transcript sequences and approved replies.
- Close the session and confirm additional turns are rejected while transcript history remains readable.
- Delete the synthetic lead only through the approved staging cleanup process; retain the delivery audit evidence.

## 6. Promotion decision

- Record every command result, smoke JSON, accessibility report, synthetic event ID, database migration checksum, firewall rule ID, candidate URL, rollback URL, and approver.
- Promote the exact tested staged production deployment without rebuilding it.
- After promotion, rerun public health, security headers, release readiness, platform topology, CRM reconciliation, operational status, and the active-incident read.
- If any post-promotion check fails, execute `ROLLBACK.md` immediately.

