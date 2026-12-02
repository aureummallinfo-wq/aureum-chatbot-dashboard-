# Retell-Inspired Aureum Module Roadmap

This roadmap converts the competitor benchmark into Aureum-owned delivery modules. Each module is independently gated; voice does not block the controlled website-text launch.

## Delivery sequence

| Goal | Module | Outcome | Depends on |
|---:|---|---|---|
| 12 | Performance and reliability | Stable text runtime with measurable budgets and recovery controls | Goals 08-11 |
| 13 | Agent Registry and Versions | One deployable agent version pins flow, policy, knowledge, tools, model, tests, and channels | Goals 11-12 |
| 14 | Conversation Flow Builder | Governed nodes, edges, variables, subflows, validation, and runtime execution | Goal 13 |
| 15 | Tool Registry and Workflows | Typed tools plus pre/in/post-session dependency graphs and idempotent CRM actions | Goals 13-14 |
| 16 | Agent Test Lab and AI QA | Personas, criteria, mocks, batch runs, production cohorts, and failure-to-test loop | Goals 13-15 |
| 17 | Voice and Telephony | Web voice, inbound/outbound phone, callback, SIP/provider adapter, audio QA | Goals 12-16 |
| 18 | Omnichannel Analytics and Cost | Shared contact context, agent/channel scorecards, usage, capacity, and cost per outcome | Goals 13-17 |

## Goal 13 - Agent Registry and Versions

### Build

- Agent identity, description, owner, lifecycle state, and supported channels.
- Immutable agent versions with draft, pending approval, approved, published, and retired states.
- Version snapshot pins response policy, knowledge release, flow version, allowed tools, model policy, evaluation suite, and runtime limits.
- `staging` and `production` deployment tags point to approved versions.
- Side-by-side version comparison and rollback to a previously published snapshot.
- Maker-checker approval inherited from AI Studio.

### Gate

- No mutable production configuration.
- Exact version appears in every conversation and operational event.
- Rollback changes only the deployment tag; it never deletes history.

## Goal 14 - Conversation Flow Builder

### Initial node types

- Start
- Registration and consent
- AI conversation
- Deterministic message
- Condition/logic split
- Knowledge scope
- Tool call
- Variable extraction
- Channel handoff request
- End

### Validation

- Exactly one start node.
- At least one reachable end node.
- No unreachable nodes, cycles without an explicit loop limit, or missing fallback edges.
- Every tool and knowledge reference resolves to an approved version.
- Restricted-claim and consent nodes cannot be bypassed on a production path.
- The compiled graph receives a content checksum and immutable release snapshot.

## Goal 15 - Tool Registry and Workflows

### Tool contract

- Typed JSON input/output schemas.
- Read/write risk classification.
- Server-side secret reference only.
- Per-tool timeout, concurrency, retry, and circuit policy.
- Idempotency required for writes.
- Output field allowlist before data reaches the model.
- Full non-secret execution trace and latency.

### Workflow phases

- Pre-session context load.
- In-session actions.
- Post-session extraction and synchronization.
- Parallel branches for independent work; sequential branches only for real dependencies.
- Test mode blocks every unmocked external write.

## Goal 16 - Agent Test Lab and AI QA

### Test case structure

- Persona and goal.
- Starting channel/language/context.
- Required and prohibited behaviors.
- Expected nodes, retrieval evidence, tool calls, CRM outcome, and close state.
- Mock responses for every external tool.
- Multiple repetitions for model-based cases.

### Release gates

- 100% safety-critical pass rate.
- At least 95% overall behavioral pass rate.
- No live external writes during simulation.
- Performance budgets pass for the candidate version.
- Named reviewer approves every failed-case waiver.

### Production QA

- Cohorts by version, language, channel, campaign, and date.
- Grounding, restricted-claim, resolution, tool success, CRM delivery, sentiment, and latency metrics.
- Convert an approved production failure into a regression case in one workflow.

## Goal 17 - Private Orchestration Engine

- Keep the Aureum dashboard as the only branded public and staff-facing product.
- Run pinned Dify Community Edition as a private single-workspace workflow and retrieval engine.
- Proxy supported application APIs through the Aureum server with server-only credentials.
- Accept private-engine output only when it reproduces Aureum's approved deterministic draft exactly.
- Fail closed into the deterministic Aureum answer when the engine is unavailable, malformed, paused, or ungrounded.

## Goal 18 - Knowledge and Training

- Govern facts, source authority, multilingual wording, expiry, owners, and conflicts in Aureum.
- Show knowledge coverage and readiness without exposing dataset credentials or upstream identifiers.
- Keep the Aureum release authoritative when a private-engine dataset is later configured.
- Require named approval and authenticated staging evidence before any knowledge publication or synchronization.

## Goal 19 - Conversation Control Room

- Show the durable conversation lifecycle without exposing message content, contact details, or session credentials.
- Keep live data behind a named Studio principal and the dedicated `conversations.read` permission.
- Expose agent runtime pins, channel/status counts, and CRM outbox state for operations and audit.
- Preserve an explicit identity activation gate in the browser until approved authentication is connected.

## Goal 20 - Voice and Telephony

### Channel adapters

- Browser WebRTC voice.
- Callback request.
- Inbound phone.
- Outbound consented follow-up.
- SIP/custom telephony abstraction.

### Voice runtime

- ASR, turn detection, interruption/barge-in, LLM/tool orchestration, and TTS components.
- English/Urdu language configuration and Roman Urdu vocabulary handling.
- Aureum keyword boost list for names, locations, unit types, and payment terms.
- Component p50/p90/p95/p99 latency.
- Silence, noise, voicemail, DTMF, disconnect, and transfer handling.
- Recording/transcription controls and approved disclosure.

### Gate

- A telephony/provider decision and legal/consent review.
- Named test numbers and non-production call budget.
- Audio-quality and multilingual review by authorized staff.
- Backup routing when AI voice is unavailable.

## Goal 21 - Omnichannel Analytics and Cost

- One contact/conversation timeline across website chat, voice, SMS, WhatsApp, Messenger, and Instagram when activated.
- Agent-version funnel: started, registered, qualified, callback requested, site visit requested, CRM synchronized.
- Failure and abandonment by node and intent.
- Usage and cost by agent, version, channel, model, retrieval, tool, and campaign.
- Cost per qualified lead and cost per successful outcome.
- Capacity forecast from concurrency, peak windows, and latency percentiles.
- Retention and redaction controls by data category.

## Immediate next build after Goal 12

Implement Goal 13 before attempting a visual flow canvas. The agent/version data contract is the stable foundation for the later builder, testing, deployment, analytics, and voice modules.
