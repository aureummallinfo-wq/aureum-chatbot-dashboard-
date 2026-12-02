# Goal 15 - Tool Registry and Workflows

## Delivered locally

- Immutable, versioned registry for seven narrow session, CRM, inventory, sales, outcome, and analytics tools.
- Typed input/output field metadata and strict runtime input validation.
- Output allowlists before handler data can enter workflow receipts or model-visible context.
- Read/write risk, consent, server-secret binding, transcript visibility, timeout, concurrency, retry, circuit, and activation policies.
- Three-phase workflow DAG covering pre-session, in-session, and post-session work.
- Validation for unknown references, invalid phases, cycles, missing dependencies, phase inversion, undeclared input, wrong input types, and missing write idempotency.
- Bounded parallel test runner with dependency ordering, retry, timeout, failure propagation, and privacy-safe receipts.
- Fail-closed test boundary that rejects every unmocked external write before any node executes.
- Separate `tools.read` and `tools.execute` permissions, protected catalog metadata API, and `/studio/tools` activation shell.

## Activation boundary

The current runner is deliberately test-only. It cannot perform a live external action. Catalog metadata contains only whether a server-side secret reference is required; it never contains the reference name or value. Live CRM, inventory, callback, and analytics adapters require approved browser identity, least-privilege server credentials, non-production verification, maker-checker approval, idempotency evidence, audit evidence, and a rollback path.

## Verification

Run:

```powershell
npm run test:tools
npm run typecheck
npm run lint
npm test
npm run build
```

The focused suite verifies contract uniqueness, permissions, write idempotency, output policy, secret-safe metadata, DAG validation, phase order, input typing, parallel execution, output filtering, mock enforcement, failure propagation, and the activation-gated workspace.

## Remaining evidence

- Approved staff browser identity and named-principal session.
- Server-side integration secret references with rotation ownership.
- Non-production CRM, inventory, sales-task, and analytics adapters.
- Audit persistence for real invocation receipts.
- Staging timeout, retry, circuit, duplicate-write, and reconciliation drills.
- Independent approval to enable each live tool version.
