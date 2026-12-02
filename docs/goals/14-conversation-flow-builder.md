# Goal 14 - Conversation Flow Builder

**Status:** In progress  
**Contract:** `aureum-flow-builder-2026-11-30.v1`  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal14.v1`  
**Database schema:** 7

## Outcome

Aureum now has a governed, declarative conversation-graph foundation and an accessible read-only canvas preview for the first website flow. The future interactive editor remains only a client of this contract; it cannot bypass compilation, safety validation, approval, or immutable publishing.

## Implemented node types

- Start
- Registration and consent
- AI conversation
- Deterministic multilingual message
- Condition/logic split
- Knowledge scope
- Tool call
- Variable extraction
- CRM channel-handoff request without live-agent chat takeover
- Published subflow reference with bounded nesting depth
- End

The repository includes `src/flows/templates/aureum-website-concierge-v1.json` as the first governed website-flow candidate. It captures registration/consent, the name-and-phone minimum identity rule, qualification variables, interest routing, multilingual safe fallback, and grounded Aureum conversation behavior.

## Compiler gates

- Exactly one start node and at least one reachable end.
- Unique node and edge IDs with resolved endpoints.
- No unreachable nodes or non-end nodes without outgoing edges.
- Exactly one condition fallback.
- Tool nodes require success and error edges; writes require idempotency.
- Knowledge and tool references must resolve to approved versions.
- Every customer interaction or external action is dominated by registration and consent.
- AI and deterministic-message nodes require the restricted-claim policy guard.
- Cycles require an explicit bounded loop edge.
- Canonical sorting produces a deterministic SHA-256 compiled checksum.

## Runtime foundation

The runtime executes only a validated compiled snapshot. It maintains current node, variables, loop counters, bounded trace, waiting/completed state, and a 100-transition safety ceiling. External effects are returned as typed actions for the orchestrator; graph content is never evaluated as JavaScript.

## Lifecycle

Authors create a validated immutable version. A different named principal approves it. An AI manager publishes it. Agent versions may reference only published flow versions. Graph, compiled snapshot, validation report, and checksums are protected from update or deletion.

## Remaining evidence

- Install project dependencies and run semantic TypeScript, Vitest, ESLint, and the production build.
- Apply migration 0007 to the named staging Chatbot Database.
- Activate the approved Studio identity provider.
- Publish and execute the first staging website flow with a named author and approver.
- Run invalid-graph rejection, bounded-loop, rollback, and forward-recovery drills in staging.
- Activate, visually test, and then add authenticated drag/drop editing to the current read-only canvas preview.

Goal 14 remains **In progress** until those gates are complete.
