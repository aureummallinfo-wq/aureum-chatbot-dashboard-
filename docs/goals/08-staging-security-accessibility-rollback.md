# Goal 08 - Staging, Security, Accessibility, and Rollback Gates

**Status:** In progress  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal08.v1`  
**Readiness endpoint:** `GET /api/internal/release-readiness`  
**Staging smoke suite:** `scripts/staging-smoke.mjs`  
**Checklist:** `docs/release/STAGING_CHECKLIST.md`  
**Rollback runbook:** `docs/release/ROLLBACK.md`

## Implemented locally

- Fail-closed staging environment validation with redacted missing/invalid key reporting.
- Read-only database connectivity and CRM-configuration readiness reporting behind the operations bearer secret.
- Public JSON content-type enforcement and 8/16 KiB body limits before service execution.
- Exact-origin browser controls and allowlisted CORS for conversation and transcript routes.
- CSP, HSTS, framing, MIME-sniffing, referrer, permissions, opener, and resource-policy headers; framework identification is disabled.
- Skip navigation, visible keyboard focus, reduced-motion behavior, and WCAG AA contrast tests for core small-text colors.
- A sixteen-check staging smoke runner that performs no lead, transcript, outbox, CRM, incident, Studio, Agent Registry, Flow Builder, or platform-identity writes.
- A staged-production promotion checklist and an additive-schema rollback strategy.
- Unit coverage for environment validation, request guards, readiness behavior, security headers, accessibility structure, and color contrast.

## Gate state

Local implementation can be reviewed now, but Goal 08 cannot be marked Ready for QA or Verified until an identified staging deployment exists. The following evidence is still external:

- Installed dependency typecheck, full unit tests, lint, and production build.
- Staged production deployment URL and healthy Goal 07-or-later rollback URL.
- Complete environment and dedicated database connectivity report.
- Live security-header, CORS, unauthorized-access, reconciliation, and smoke results.
- Browser axe/WCAG 2.2 AA and Lighthouse evidence on desktop and mobile.
- Vercel Firewall rate-limit rule and observed 429 response.
- One authorized synthetic end-to-end registration → outbox → CRM → transcript test.
- Post-promotion verification and named release approver.
