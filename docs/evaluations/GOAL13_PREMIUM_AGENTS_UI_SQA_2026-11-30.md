# Goal 13 Premium Agents and Versions UI — SQA Report

**Date:** 2026-11-30  
**Route:** `/studio/agents`  
**Result:** Local UI and contract gates passed  
**Production status:** Blocked pending approved browser identity, migration activation, and authenticated staging lifecycle evidence

## Scope

This evaluation covers the premium read-only Agents and Versions control room, its integration with the shared Aureum dashboard shell, the Retell-informed release workflow, responsive behavior, local governance evidence, and production build integrity.

The screen deliberately renders schema-valid local fixtures. It does not call protected agent APIs during static generation and does not represent local simulation as a live staging or production deployment.

## UI/UX implementation

- Added Agents as a primary Build destination and AI Studio module link.
- Added governed registry hero and identity-gated action state.
- Added explicit local-versus-live evidence banner.
- Added registry KPIs for governance, snapshot groups, environments, and production tags.
- Added premium agent identity card with registry contract and connection truth.
- Added environment-and-channel deployment matrix with fail-closed explanation.
- Added immutable version table with status, lineage, changed scope, approval, deployment, and checksum.
- Added four-stage release-readiness rail: snapshot, regression, channel test, and promotion.
- Added immutable snapshot inspector and exact normalized comparison.
- Added runtime limits and an exact runtime pin labelled as simulated local evidence.
- Added six-step maker-checker lifecycle and invariant grid.
- Added history-backed rollback empty state.
- Added responsive rules for tablet and mobile, including local table scrolling and vertical governance connectors.
- Added accessible reasons for disabled Create agent and Review history controls.

## Benchmark translation

Official Retell material was used for workflow structure, not visual cloning. The implementation adapts:

- Agent-first operational navigation.
- Draft/published separation and source-version lineage.
- Staging/production environment pointers.
- Contextual version comparison.
- Progressive simulation and regression testing.
- Per-change review for proposed optimization.

Aureum intentionally strengthens this model with independent approval, separated deployment authority, immutable checksums, exact runtime pins, fail-closed resolution, and history-backed rollback.

The durable standard is documented in `docs/UI_UX_PATTERN_SPEC.md`.

## Truth-state review

| Surface | Displayed state | Evidence boundary |
|---|---|---|
| Agent lifecycle | Local candidate | Contract-valid in-memory fixture |
| Agent gate | 12/12 passed | Local gate only |
| Website staging | Local gate simulation | Not an authenticated deployment |
| Production tags | 0 | No production claim |
| Published version | Published in local gate | Fixture lifecycle, not live registry data |
| Runtime pin | Staging · simulated | Label is inside the evidence panel |
| Rollback | No live history | Action remains disabled |

No credentials, actor identifiers, secrets, API keys, or database values are rendered.

## Verification results

| Gate | Result | Evidence |
|---|---:|---|
| TypeScript | Pass | `tsc --noEmit` |
| ESLint | Pass | `eslint .` |
| Installed test suite | Pass | 28 files, 151/151 tests |
| Agent local gate | Pass | 12/12 governance checks |
| Flow local gate | Pass | 16/16 compiler/runtime/governance checks |
| Performance gate | Pass | 360 samples; p95 8.403 ms vs 100 ms budget |
| Clean dependency install | Pass | 374 packages audited, 0 vulnerabilities |
| Clean-path production build | Pass | Next.js optimized build; `/studio/agents` statically generated |

Performance detail:

- p50: 5.327 ms
- p95: 8.403 ms
- p99: 36.559 ms
- maximum: 57.225 ms
- budget: 100 ms p95

## Responsive review

| Viewport | Client width | Document width | Result |
|---:|---:|---:|---|
| 1440 px | 1425 px | 1425 px | Pass |
| 1024 px | 1009 px | 1009 px | Pass |
| 768 px | 753 px | 753 px | Pass |
| 390 px | 390 px | 390 px | Pass |
| 320 px | 320 px | 320 px | Pass |

The version and deployment tables intentionally exceed narrow container width and scroll only inside `.tableShell`. They do not increase document or body width.

Visual checks were completed for:

- Desktop hero, evidence, KPIs, agent identity, and deployment matrix.
- Desktop version registry, readiness rail, snapshot inspector, comparison, runtime panels, governance, and rollback.
- Mobile navigation, hero, disabled action explanation, evidence banner, and metric flow.

## Accessibility review

- Preserves skip navigation and `main#main-content`.
- Maintains one page-level heading and labelled sections.
- Uses native table structure with header scopes and accessible names.
- Uses text-backed status badges; color is supplementary.
- Associates disabled controls with their blocking reason.
- Preserves visible focus and reduced-motion rules.
- Keeps critical state visible without hover.
- Keeps dark-panel secondary text on high-contrast surfaces.

This review verifies implementation structure and visual behavior. It is not a substitute for authenticated assistive-technology testing in staging.

## Files changed

- `src/components/dashboard-shell.tsx`
- `src/app/studio/page.tsx`
- `src/app/studio/agents/page.tsx`
- `src/app/globals.css`
- `docs/UI_UX_PATTERN_SPEC.md`
- `README.md`
- `docs/GOAL_TRACKER.md`

## Remaining activation gates

1. Apply migration `docs/sql/0006-agent-registry-and-versions.sql` to the dedicated staging Chatbot Database.
2. Connect the approved browser identity provider to named Studio principals.
3. Create a real agent and immutable version through protected APIs.
4. Submit and approve through separate principals.
5. Deploy one staging website tag with a deployment principal.
6. Run authenticated channel smoke and regression tests.
7. Rehearse a history-backed rollback with a concrete reason.
8. Repeat responsive and assistive-technology verification against real data.

Until those gates pass, production controls remain disabled and production deployment remains blocked.
