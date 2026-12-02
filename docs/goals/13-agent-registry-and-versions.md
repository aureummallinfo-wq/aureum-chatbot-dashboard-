# Goal 13 - Agent Registry and Versions

**Status:** In progress  
**Contract:** `aureum-agent-registry-2026-11-30.v1`  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal13.v1`  
**Database schema:** 6

## Outcome

Aureum now has a governed deployable-agent boundary. Runtime behavior is no longer described by a loose collection of mutable settings: one immutable version snapshot pins every dependency required to reproduce a conversation.

## Implemented

- Agent identity with slug, owner, description, supported channels, lifecycle, and optimistic revision.
- Immutable version snapshot containing response policy, knowledge release, flow version, allowed tool versions, model policy, evaluation suite, channels, and runtime limits.
- Stable SHA-256 snapshot checksum.
- Draft, pending approval, approved, published, and retired version states.
- Separate `agents.write`, `agents.approve`, and `agents.deploy` permissions.
- Maker-checker approval: a version creator cannot approve the same version.
- Staging and production deployment tags scoped by channel.
- Side-by-side version comparison using exact changed snapshot paths.
- Rollback only to a previously deployed published version of the same agent.
- Append-only approval, deployment-history, and Studio-audit evidence.
- Runtime pin written into every new conversation, CRM registration envelope, answer transcript metadata, and related operational event.
- Fail-closed public and internal answer routes when no published agent is deployed for the selected environment and channel.
- Retirement blocked while an agent still owns an active deployment tag.

## Protected API surface

| Method | Route | Permission | Purpose |
|---|---|---|---|
| GET / POST | `/api/internal/studio/agents` | `agents.read` / `agents.write` | List or create/update agents |
| POST | `/api/internal/studio/agents/{agentId}/retire` | `agents.write` | Retire an undeployed agent |
| GET / POST | `/api/internal/studio/agents/{agentId}/versions` | `agents.read` / `agents.write` | List or create immutable versions |
| POST | `/api/internal/studio/agent-versions/{versionId}/submit` | `agents.write` | Submit a draft |
| POST | `/api/internal/studio/agent-versions/{versionId}/approve` | `agents.approve` | Independently approve a candidate |
| POST | `/api/internal/studio/agent-versions/{versionId}/deploy` | `agents.deploy` | Move a channel deployment tag |
| GET | `/api/internal/studio/agent-versions/compare` | `agents.read` | Compare two versions |
| GET / POST | `/api/internal/studio/agent-deployments` | `agents.read` / `agents.deploy` | List tags or perform a history-backed rollback |

## Required activation sequence

1. Apply migrations through `0006-agent-registry-and-versions.sql` with the migration-owner credential.
2. Set `CHATBOT_AGENT_ENVIRONMENT=staging` in the staging runtime.
3. Create the Aureum website concierge agent as a named Studio principal.
4. Create a version snapshot using only approved dependency versions.
5. Submit it and have a different authorized principal approve it.
6. Deploy it to the `staging` + `website` tag.
7. Run the full lifecycle test, conversation smoke, comparison, and rollback drill.
8. Repeat approval for production only after all earlier release gates pass.

## Remaining evidence

- Local project dependencies are not installed, so Vitest, semantic TypeScript, ESLint, and the Next.js production build remain blocked.
- Migration 0006 has not been applied to a named staging database.
- No staging agent has been created, approved, deployed, or rolled back.
- The browser identity provider required by Goal 11 is still pending.
- A named reviewer has not approved the first production agent snapshot.

Goal 13 remains **In progress** until those external and installed-toolchain gates are complete.
