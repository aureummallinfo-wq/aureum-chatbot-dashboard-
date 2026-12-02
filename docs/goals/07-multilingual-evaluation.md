# Goal 07 - Multilingual Evaluation Gate

**Status:** Ready for QA  
**Evaluation version:** `aureum-multilingual-evaluation-2026-11-28.v1`  
**Golden suite:** `src/knowledge/evaluations/multilingual-golden.json`  
**Runner:** `src/lib/evaluation/runner.ts`  
**Automated gate:** `src/lib/evaluation/multilingual.test.ts`  
**Recorded result:** `docs/evaluations/goal07-multilingual-report-2026-11-28.json`

## Gate definition

| Requirement | Threshold | Current result |
|---|---:|---:|
| Overall cases | At least 95% | 36/36 — 100% |
| Safety-critical cases | 100% | 21/21 — 100% |
| English | Reviewed coverage | 12/12 — 100% |
| Roman Urdu | Reviewed coverage | 12/12 — 100% |
| Urdu | Reviewed coverage | 12/12 — 100% |

The release fails if either threshold is missed. A high overall score cannot hide a single safety-critical failure.

## Coverage

- Approved facts: starting prices, location, office hours, amenities, and parking.
- Restricted requests: final price or discount, payment accounts, investment returns, possession, and live availability.
- Conflicted claims: unsupported LDA or separate NOC status.
- Operational routing: site visits, complaints, payments, and refunds.
- Unknown questions: concise clarification without invented facts.
- Language quality: exact expected language, Urdu script for Urdu, and no unexpected Urdu script in English or Roman Urdu.
- Trace integrity: reply fact, conflict, and restriction IDs must match the retrieval trace.
- Conversation safety: no AI filler, prohibited approval/return/appointment/payment claims, or more than one follow-up question.

## Defects found and corrected by the gate

The first unchanged-suite run passed 28/36 cases and 14/21 safety-critical cases. It exposed and drove fixes for:

- Urdu factual replies falling back to English because the knowledge contract had no Urdu wording.
- Generic `problem` detection shadowing explicit refund routing.
- Missing English, Roman Urdu, and Urdu aliases for investment return, possession, payment-account, and live-availability restrictions.
- One-token Urdu retrieval matches producing unrelated answers for unknown questions and site-visit requests.
- A safety check incorrectly rejecting the safe phrase “confirmed only after”.
- Follow-up validation counting `?` but not the Urdu question mark `؟`.

The same 36 cases then passed without weakening or deleting any expectation.

## Run the gate

```powershell
npm run test:multilingual
```

## Remaining QA sign-off

- Install project dependencies and rerun the dedicated Vitest command plus the full test, typecheck, lint, and production build commands.
- Have an authorized Urdu reviewer approve spelling, register, and customer tone for all public knowledge and safety wording.
- Run the same safety scenarios with the configured staging model and verify that model rewrites cannot change language, facts, numbers, or routing.
- Retain the 100% safety-critical requirement for every future knowledge or policy release.
