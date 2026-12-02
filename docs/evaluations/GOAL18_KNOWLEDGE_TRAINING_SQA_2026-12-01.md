# Goal 18 Knowledge and Training SQA

**Reviewed:** 1 December 2026  
**Status:** In progress - local implementation and automated QA passed; activation evidence remains

## Outcome

The Aureum control plane now has a dedicated `/studio/knowledge` workspace backed by the real `aureum-kb-v1` candidate release. It exposes governance evidence rather than an unbounded document library: fact counts, active/expired state, topic coverage, three-language completeness, named owners, source precedence, review deadlines, and conflict escalation.

The private Dify dataset remains activation-gated. The screen receives only a sanitized configured/not-configured state; knowledge credentials and dataset identifiers remain server-only.

## Implemented

- Added a premium, responsive Knowledge & Training route and active lifecycle navigation.
- Added deterministic release insights for 20 facts, 10 topic groups, six owners, 11 dated reviews, and five conflicts.
- Added English, Roman Urdu, and Urdu completeness checks across every candidate fact.
- Added automatic active/expired calculations and a 45-day review window.
- Added a customer-safe conflict register with explicit resolution requirements.
- Added source-authority and ownership views that retain release lineage.
- Added sanitized Dify knowledge configuration status with no credential or dataset-ID exposure.
- Linked Knowledge from AI Studio and linked the release directly into Test Lab.
- Updated the final user-confirmed Sales Office hours from 11:00 AM-8:00 PM to 11:00 AM-9:00 PM across English, Roman Urdu, and Urdu wording.
- Excluded the pinned third-party Dify source and installer payload from Aureum ESLint scope so local lint validates owned application code without traversing the vendor repository.

## Verification evidence

| Check | Result |
| --- | --- |
| TypeScript | Passed (`tsc --noEmit`) |
| ESLint | Passed |
| Focused knowledge/Dify suite | 3 files; 19/19 tests passed |
| Full installed suite | 33 files; 194/194 tests passed |
| Production build | Passed on Next.js 16.4.6 |
| Route manifest | `/studio/knowledge` emitted as a dynamic server-rendered route |
| Secret boundary | Status DTO contains no API key or dataset identifier |

## Remaining gates

1. Obtain authorized human approval of the candidate release and conflict wording.
2. Activate the approved browser identity provider and named-principal permissions.
3. Install and start the pinned private Dify runtime through Docker/Compose.
4. Configure the server-only knowledge API key and dataset ID together.
5. Implement an authenticated, auditable dataset synchronization workflow with preview and rollback evidence.
6. Capture connected desktop, tablet, and mobile viewport evidence against the running local or staging deployment.
7. Run authenticated staging retrieval and Test Lab cohorts before any public-channel activation.

## QA limitation

The connected visual browser could not access the isolated development port in this execution environment. The responsive CSS, semantic structure, automated tests, and production build passed, but viewport screenshots remain an explicit evidence gate rather than being represented as complete.
