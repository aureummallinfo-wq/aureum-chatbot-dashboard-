# Agent Registry Operating Contract

## Core rule

Production never reads an editable draft. It resolves one `production + channel` deployment tag and pins that exact agent/version/checksum/generation into the conversation before accepting customer content.

## Duties

- **Content editor / AI manager:** create the agent and draft version snapshot.
- **Release approver:** independently validate and approve the submitted checksum.
- **AI manager / super admin:** deploy the approved version or roll back a tag.
- **Auditor:** compare versions and inspect the append-only audit/deployment history.

The creator must not approve the same version. An approver must not deploy it. API credentials are server-side bootstrap controls only; browser activation still requires the approved identity provider.

## Version contents

Treat the following as one release unit: response policy, knowledge release, flow, tool versions, model policy, evaluation suite, supported channels, and runtime limits. Any change creates a new version and checksum.

## Deployment

- Staging and production tags are independent.
- Tags are scoped by channel.
- Deploying changes only the pointer; it does not mutate either version.
- The runtime fails closed if a tag is missing.
- Do not retire an agent until every active deployment tag has moved away from it.

## Rollback

Rollback must target a published version previously present in deployment history for the same environment and channel. Record a concrete reason. Rollback advances the deployment generation and preserves both versions and the complete history.

## Evidence checklist

- Candidate checksum captured before approval.
- Creator and approver are different named principals.
- Version comparison reviewed.
- Evaluation and performance gates reference the candidate version.
- Staging deployment generation recorded.
- New conversation reports the expected runtime pin.
- Operational event is tagged with the same version.
- Rollback and forward-recovery drill both succeed.
