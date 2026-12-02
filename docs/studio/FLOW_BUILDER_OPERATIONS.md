# Flow Builder Operating Contract

## Rule

No draft graph runs in staging or production. Only a published immutable compiled snapshot may be referenced by an approved agent version.

## Authoring

Use declarative nodes, predicates, and typed edges. Never place executable JavaScript, credentials, arbitrary HTTP requests, or database queries in a graph. Tool execution belongs to the governed Tool Registry planned for Goal 15.

## Safety review

Review the compiler report, graph checksum, compiled checksum, consent-dominance result, approved references, loop limits, condition fallbacks, tool error paths, and every terminal outcome. The author cannot approve the same version; the approver cannot publish it.

## Runtime

External effects are typed orchestration actions. A write-tool node must be idempotent. Channel handoff creates a CRM request such as callback or site visit; it does not activate live human takeover inside public chat.

## Roll-forward practice

Published snapshots remain immutable. Correct a flow by creating a new version, validating it, approving it, and updating the Agent Registry to a new agent version. Rollback moves the agent deployment tag to a previously published agent snapshot; history is never deleted.
