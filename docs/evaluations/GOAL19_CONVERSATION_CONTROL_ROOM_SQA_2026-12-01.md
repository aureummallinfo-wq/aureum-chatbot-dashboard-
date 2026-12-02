# Goal 19 Conversation Control Room — Local SQA

**Review date:** 1 December 2026  
**Disposition:** Local implementation passed; staging activation remains blocked

## Delivered

- Premium `/conversations` workspace and navigation entry.
- Explicit website-active and three-channel-planned rollout.
- Durable five-boundary request path.
- Privacy-minimized `GET /api/internal/studio/conversations` contract.
- New `conversations.read` least-privilege permission.
- Status/channel filters and bounded 1–100 row limit.
- Postgres summary/list projections that omit message content, contact fields, and session credentials.
- Sanitized readiness model that never treats server configuration as browser authorization.
- Retention, duplicate-lead, CRM retry, AI-only reply, and endpoint-authority documentation.

## Automated evidence

| Gate | Result |
|---|---:|
| TypeScript | Passed |
| ESLint | Passed |
| Focused Conversations suite | 7/7 passed |
| Full Vitest regression | 201/201 passed across 36 files |
| Next.js production build | Passed |
| `/conversations` route in build manifest | Present, dynamic |
| `/api/internal/studio/conversations` route in build manifest | Present, dynamic |

The focused suite verifies permission denial, filter bounds, response privacy flags, privacy-safe DTO shape, Postgres count coercion, bound SQL filters, safe SQL projection, configured readiness, and activation-gated readiness.

## Manual inspection outcome

Source-level responsive rules and the production render pipeline passed. A live viewport capture could not be collected in this execution environment because browser and shell access to the local development socket were denied or timed out. No visual-pass claim is made from that attempt.

## Remaining evidence

- Approved browser identity provider and named-principal mapping.
- Staging Chatbot Database identity verification and migration evidence.
- Signed CRM receiver configuration and reconciliation evidence.
- Authenticated staging summary/list response using non-production data.
- Desktop, tablet, and mobile viewport screenshots plus keyboard and screen-reader review.
- Retention execution and access-audit evidence.

Production must remain blocked until these gates are completed.
