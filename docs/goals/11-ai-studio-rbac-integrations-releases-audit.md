# Goal 11 - AI Studio, RBAC, Integrations, Releases, and Audit

**Status:** In progress  
**Release candidate:** `aureum-release-candidate-2026-11-30.goal11.v1`  
**Studio contract:** `aureum-ai-studio-2026-11-30.v1`  
**Database schema version:** 5  
**Studio shell:** `GET /studio`

## Implemented locally

- Six named-administrator roles with an explicit, deny-by-default permission map.
- Per-principal internal API keys stored only as SHA-256 hashes, with expiry and revocation fields.
- Protected, no-store document, release, integration, and audit endpoints.
- Optimistic revision control for documents and integrations; stale writers receive a conflict instead of overwriting.
- Immutable document revisions with canonical content checksums.
- Release snapshots tied to the exact document revision and checksum.
- Maker-checker approval: a release creator cannot approve the same release.
- Publication only after independent approval and only while the approved revision is still current.
- Integration records store non-secret configuration and an environment-variable name in `secretRef`; secret-like setting keys are rejected.
- Append-only audit records for successful governed mutations, containing identifiers and non-secret metadata only.
- Explicit, one-time first-administrator bootstrap with a 30-day API key displayed once.
- A non-interactive Studio shell that communicates the activation gate without accepting browser credentials.

## Internal API surface

| Method and path | Permission | Behavior |
|---|---|---|
| `GET/POST /api/internal/studio/documents` | `documents.read/write` | List or save governed documents |
| `GET/POST /api/internal/studio/releases` | `releases.read/create` | List releases or snapshot the current revision |
| `POST /api/internal/studio/releases/{id}/approve` | `releases.approve` | Independently approve a pending release |
| `POST /api/internal/studio/releases/{id}/publish` | `releases.publish` | Publish an approved, still-current release |
| `GET/POST /api/internal/studio/integrations` | `integrations.read/write` | List or save non-secret integration metadata |
| `GET /api/internal/studio/audit` | `audit.read` | Read append-only audit history |

These endpoints are an internal control-plane interface for approved API or CLI use. They are not a substitute for browser session authentication.

## Remaining activation gates

- Select and connect an approved hosted identity provider or enterprise SSO.
- Bind its immutable external subject to named Studio principals; never authorize by mutable email alone.
- Provision additional administrators through the approved identity-management workflow and verify separation of duties with two people.
- Apply migrations 0001-0005 to a dedicated staging Chatbot Database, configure schema identity 5, and run the database verifier.
- Bootstrap the first administrator only from an authorized shell, store the displayed key in the approved secret manager, clear terminal history, and rotate or revoke it after identity-provider activation.
- Add durable denied/failed-access event ingestion from the hosting security log if required by the final audit policy.
- Run installed dependency typecheck, full Vitest, lint, build, accessibility review, and the sixteen-check staging smoke suite.

No external identity provider, administrator, secret, database, or deployment was created by the local implementation.
