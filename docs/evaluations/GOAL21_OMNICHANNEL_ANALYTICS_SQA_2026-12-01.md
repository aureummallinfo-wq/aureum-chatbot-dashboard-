# Goal 21 Omnichannel Analytics and Cost — Local SQA

**Review date:** 1 December 2026  
**Disposition:** Aggregate foundation passed; identity, outcome, pricing, and staging evidence remain blocked

## Delivered

- Premium `/analytics` activation and governance workspace.
- Approved 7, 30, and 90-day reporting windows.
- Journey funnel with explicit source authority and qualification gap.
- Channel and agent-version aggregate contracts.
- Assistant usage-mode and CRM-delivery evidence.
- Operation volume, peak hourly starts, active sessions, and turn p95 capacity signals.
- Configured runtime concurrency context.
- Explicitly unavailable PKR total and cost-per-qualified-lead fields.
- New `analytics.read` least-privilege permission.
- Protected `/api/internal/studio/analytics/overview` endpoint.
- Updated Goal 00–21 platform overview and regression metric.

## Automated evidence

| Gate | Result |
|---|---:|
| TypeScript | Passed |
| ESLint | Passed |
| Focused Analytics suite | 7/7 passed |
| Full Vitest regression | 217/217 passed across 41 files |
| Next.js production build | Passed |
| `/analytics` route | Present, dynamic |
| `/api/internal/studio/analytics/overview` route | Present, dynamic |

The focused suite covers permission denial, bounded windows, exact time boundaries, privacy flags, explicit cost unavailability, SQL aggregation, decimal p95 rounding, inactive-channel zero fill, parameter binding, sensitive-column exclusion, database readiness, identity gating, and runtime limit presentation.

## Non-claims

- No production or staging customer data was queried.
- No qualification count is available.
- No provider usage ledger or pricing version is installed.
- No PKR cost, lead value, conversion rate, ROI, forecast, or cost-per-outcome is claimed.
- No responsive viewport or assistive-technology pass is claimed in this environment.

## Remaining evidence

- Approved browser identity and authorized analytics roles.
- Staging aggregate results from controlled non-production data.
- Typed qualification and sales-outcome events reconciled with CRM.
- Append-only usage ledger and approved pricing versions.
- Verified cost-per-outcome calculation and reconciliation.
- Load, peak-window, forecast, retention, accessibility, and visual evidence.

Production analytics must remain locked until these controls are complete.
