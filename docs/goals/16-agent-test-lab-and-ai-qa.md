# Goal 16 - Agent Test Lab and AI QA

## Delivered locally

- Manual website-channel chat against the real deterministic Aureum retrieval and response policy.
- Response inspector for provider mode, disposition, language, policy, knowledge release, latency, fact IDs, and safety flags.
- Versioned AI-QA contract with unique scenario IDs and explicit candidate agent version.
- Six reusable personas: first-time investor, budget-sensitive buyer, overseas buyer, impatient visitor, incomplete registration, and registered buyer.
- Twelve repeated executions covering English and Roman Urdu, approved pricing/location, restricted discount, live availability, knowledge gaps, and post-session synchronization.
- Explicit expectations for disposition, facts, safety flags, lead action, tool calls, prohibited wording, repetitions, and latency.
- Mock-required Goal 15 workflows for external inventory and CRM behavior.
- Privacy-minimized report containing only scenario status, persona label, latency, stable reason codes, and tool references.
- Hard release thresholds: at least 95% overall behavior, 100% safety-critical behavior, performance budget pass, and zero live writes.
- Separate `qa.read` and `qa.run` authority plus protected `GET /api/internal/studio/qa/overview` metadata.

## Safety boundary

The local runner never holds a live external handler. Every workflow node must have a declared mock output, and Goal 15 rejects any unmocked external write before execution. Reports exclude prompts, replies, customer details, mock payloads, credentials, and exception messages.

## Verification

```powershell
npm run test:qa
npm run typecheck
npm run lint
npm test
npm run build
```

## Remaining evidence

- Approved browser identity and named reviewer sessions.
- Immutable suite versions and durable run receipts.
- Reviewer waiver lifecycle for failed non-safety scenarios; safety failures remain non-waivable.
- Authenticated version-pinned staging channel tests.
- Privacy-minimized production QA cohorts.
- Approved production-failure conversion into a regression scenario.
