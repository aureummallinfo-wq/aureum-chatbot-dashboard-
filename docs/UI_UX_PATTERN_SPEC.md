# Aureum Dashboard UI/UX Pattern Specification

**Status:** Active design standard  
**Last updated:** 2026-11-30  
**Applies to:** Platform Overview, AI Studio, Agents and Versions, Flow Builder, and all planned lifecycle modules  
**Primary benchmark lens:** Retell AI's operational information architecture, adapted to Aureum's retail chatbot and maker-checker governance model

## 1. Purpose

This document defines the reusable UI/UX patterns for the Aureum Chatbot Multi Level Dashboard. It is both a design reference and an implementation contract. New screens should feel like parts of one premium control plane, expose operational truth at a glance, and make risky actions visibly governed.

The Retell benchmark is used to understand effective workflow structure: where users find agents, how drafts and published versions are separated, how testing stays near configuration, and how environment promotion is represented. Aureum must not copy Retell's branding, wording, proprietary artwork, or exact layouts. It should adopt the strongest interaction principles and improve them for a retail, multilingual, evidence-led platform.

## 2. Product experience principles

1. **Truth before activity.** A user must know whether a value is live, simulated, local, pending, blocked, or planned before being invited to act.
2. **One visible release loop.** Draft, validate, compare, approve, deploy, pin, observe, and roll back should read as one connected lifecycle.
3. **Progressive disclosure.** Show release state and risk first; reveal checksum, dependency, policy, and runtime detail in the next layer.
4. **Context stays visible.** Testing, comparison, version history, and environment state should remain adjacent to the agent or flow being examined.
5. **Dense, not crowded.** Prefer compact tables, badges, rails, and two-column workspaces over large decorative cards with little information.
6. **Evidence is first-class.** Checks, test results, immutable snapshots, approval actors, deployment tags, and runtime pins are product content—not implementation trivia.
7. **Safe defaults are visible.** Missing deployment tags fail closed. Disabled actions explain the missing prerequisite.
8. **Retail outcomes stay legible.** Agent configuration should connect to customer service, qualification, product guidance, order support, CRM delivery, and channel coverage.

## 3. Benchmark translation: Retell pattern to Aureum pattern

| Retell interaction pattern | Why it works | Aureum adaptation | Aureum improvement |
|---|---|---|---|
| Agents page as the operational entry point | Users begin with a searchable inventory, not a configuration maze | Agents is a primary Build destination between AI Studio and Flow Builder | The registry also exposes governance, channel tags, exact snapshot status, and production readiness |
| Stable agent header with version, environment, and testing access | The current working context remains visible while users edit or test | Keep agent identity, lifecycle, exact version, environment tag, and test state in a persistent screen header when editing is activated | Add role-aware approval and deployment controls; never collapse them into a generic Publish button |
| Draft and Published version groups | Users can distinguish experimental work from immutable releases | Use explicit states: draft, pending approval, approved, published, retired | Enforce independent approval, immutable checksums, and actor separation |
| Parallel drafts with source-version lineage | Teams can work concurrently and understand where a draft came from | Show source version, changed scope, checksum, and approval state in every version row | Compare normalized dependencies and exact changed paths, not release-note prose alone |
| Staging and production environment tags | Traffic can move between versions without rebinding downstream integrations | Represent each environment and channel as a pointer to one exact published snapshot | Pin version, checksum, and generation to every conversation; fail closed if the pointer is absent |
| Testing opens beside agent configuration | Users validate without losing the configuration they are inspecting | Future authenticated editor uses a side panel for quick chat, channel preview, and scenario selection | Separate local simulation, regression evidence, real channel smoke, and production promotion |
| Contextual version comparison | Users inspect changes while retaining the surrounding agent structure | Comparison panel shows source/candidate, changed-path count, exact old/new values, and unchanged groups | Default to read-only comparison and require approval after comparison |
| Simulation and batch-test history | Quality work is repeatable and reviewable | Test Lab will store cases, version target, run status, score, and failure evidence | Link failed production conversations back to reproducible regression cases without silently changing the live agent |
| AI-proposed changes with per-change review | Suggested edits remain accountable | Proposed optimizations display current/proposed values and accept/reject decisions | A proposal cannot bypass maker-checker approval or immutable version creation |

## 4. Aureum release mental model

```mermaid
flowchart TD
  A["Registry candidate"] --> B["Draft snapshot"]
  B --> C["Local and regression evidence"]
  C --> D["Exact version comparison"]
  D --> E["Independent approval"]
  E --> F["Environment and channel tag"]
  F --> G["Conversation runtime pin"]
  G --> H["Observe or history-backed rollback"]
```

The UI must make the current point in this lifecycle obvious. A green local gate must never visually imply a live staging deployment. A staging simulation must never visually imply production readiness.

## 5. Global application shell

### 5.1 Navigation hierarchy

- Primary Build navigation: Overview, AI Studio, Agents, Flow Builder.
- Lifecycle navigation: Knowledge, Test Lab, Quality, Analytics, Deployments.
- Build destinations are real links only when a usable screen exists.
- Planned destinations are visually muted, marked as planned, and not presented as functional links.
- The active destination uses the Aureum gold accent, a restrained surface tint, and `aria-current="page"`.
- Mobile retains the four active Build icons. Lifecycle items remain out of the compact navigation until a deliberate mobile pattern is implemented.

### 5.2 Top bar

- Breadcrumbs always show section and current page.
- Environment state appears as a compact pill, never as plain text lost in the page body.
- Profile and notification controls may be visible but must remain disabled until their flows exist.
- At narrow widths, lower-value utilities disappear before core navigation or environment truth.

### 5.3 Page hero

Every screen begins with:

- A short uppercase eyebrow that names the operational domain.
- A benefit-led heading using the display typeface.
- One paragraph that explains the governed outcome.
- A maximum of one primary and one secondary state/action cluster.
- Disabled primary actions paired with an explicit prerequisite such as `Identity gated`.

The hero is not a marketing banner. It should orient the operator, communicate risk, and establish what the screen controls.

## 6. Information-density system

### 6.1 Hierarchy layers

| Layer | Purpose | Preferred pattern |
|---|---|---|
| 1 | Immediate operational truth | Evidence banner, environment pill, KPI row |
| 2 | Primary work object | Dark identity card plus dense operational panel |
| 3 | Inventory and history | Native table with compact status badges |
| 4 | Exact configuration evidence | Snapshot inspector, comparison panel, runtime pin |
| 5 | Governance and recovery | Lifecycle rail, invariants, rollback history |

### 6.2 Density rules

- Use cards for identities, summaries, and bounded decision areas.
- Use tables for repeated operational records, versions, tags, runs, permissions, and deployments.
- Use definition lists for fixed metadata on a single object.
- Use rails for ordered readiness or lifecycle states.
- Avoid card grids when users need to compare the same fields across more than three records.
- Keep one dominant visual panel per viewport section. Other panels should support it, not compete with it.
- Truncate long identifiers visually while preserving the complete value in `title`, accessible text, or a detail surface.
- Tables must scroll inside their own shell; they must never create document-level horizontal overflow.

## 7. Agents and Versions screen pattern

The Agents screen is the registry control room. It is not yet an editable builder and must not call protected APIs during static rendering.

### 7.1 Screen order

1. Governed agent registry hero.
2. Local-versus-live evidence banner.
3. Four-metric registry summary.
4. Agent identity and deployment matrix workspace.
5. Version registry table with lineage.
6. Release-readiness rail.
7. Immutable snapshot and exact comparison workspace.
8. Runtime limits and conversation pin.
9. Maker-checker lifecycle and invariants.
10. Rollback history or protected empty state.

### 7.2 Agent identity card

The dark identity card establishes the primary work object. It must show:

- Display name and stable slug.
- Candidate/live distinction.
- Supported channels.
- Registry contract version.
- Lifecycle evidence source.
- Live database connection state.
- Production deployment state.

The card may use depth, a restrained gold glow, and a premium dark surface. It must not use decorative effects that obscure text or imply a live state.

### 7.3 Deployment matrix

- Rows are channels: Website, WhatsApp, Messenger, Instagram.
- Columns are environments: Staging and Production.
- Each cell represents one environment-and-channel tag.
- Possible labels include `Not deployed`, `Local gate simulation`, `Pending evidence`, or an exact published version once authenticated data exists.
- A local simulation uses gold, not green, because it is evidence but not a live deployment.
- Missing tags are paired with the fail-closed runtime rule.

### 7.4 Version registry

Every row should expose:

- Exact version identifier.
- State.
- Source-version lineage.
- Changed scope.
- Approval state.
- Environment assignment or simulation state.
- Truncated checksum with access to the complete value.

Published snapshots are immutable. Draft rows must not use visual language that implies traffic assignment.

### 7.5 Release-readiness rail

The readiness rail translates the build-test-release loop into four glanceable stages:

| Stage | Question answered | Current local evidence |
|---|---|---|
| Snapshot | Is the version contract valid? | Schema parsed |
| Regression | Did governed checks pass? | 12/12 local gate |
| Channel test | Has the target channel been exercised? | Website simulation only |
| Promotion | Can traffic move to this version? | Blocked until identity and staging exist |

Completed local checks use green. Simulation uses gold. Gated promotion uses violet or neutral. Production success is reserved for authenticated deployment evidence.

### 7.6 Immutable snapshot inspector

The inspector groups everything required to reproduce behavior:

- Response-policy version.
- Knowledge-release version.
- Flow version.
- Allowed tools and tool versions.
- Model provider, model, temperature, and deterministic fallback.
- Evaluation-suite version.
- Runtime limits.
- Supported channels.
- SHA-256 checksum.

The inspector should use a dark surface to distinguish immutable release evidence from editable or summary content.

### 7.7 Exact comparison

- Clearly name the source and candidate versions.
- State the number of changed paths.
- Show old and new values side by side.
- Confirm which dependency groups remain unchanged.
- Keep the comparison read-only until authenticated editor flows exist.
- Prefer normalized field paths such as `flowVersion` to broad prose such as `updated the flow`.

### 7.8 Runtime pin

The runtime evidence panel shows the identity a conversation retains:

- Environment.
- Channel.
- Agent.
- Exact version.
- Deployment generation.
- Checksum.

Simulated values must be labelled within the panel, not only in distant explanatory text. A user scanning the panel should not mistake `staging` or `generation 1` for live data.

### 7.9 Governance lifecycle

The screen must expose these separate actions and permissions:

1. Draft — `agents.write`.
2. Submit — creator requests review.
3. Approve — independent `agents.approve` principal.
4. Deploy — `agents.deploy` principal.
5. Runtime pin — exact version, checksum, and generation.
6. Rollback — previously deployed published version with a reason.

Required invariants:

- A creator cannot approve the same version.
- A release approver cannot deploy.
- An AI manager cannot approve.
- Snapshots, approval decisions, and deployment history are immutable.
- An agent cannot retire while an active deployment tag points to it.
- Rollback requires real history and increments deployment generation.

## 8. Testing and validation interaction patterns

Retell's proximity between configuration and testing is useful, but Aureum uses a more explicit evidence ladder.

### 8.1 Progressive test ladder

1. **Inline preview:** quick deterministic checks while editing.
2. **Scenario simulation:** a user identity, goal, persona, and success criteria.
3. **Regression suite:** saved scenarios run against an exact candidate version.
4. **Channel smoke:** real browser or channel delivery in staging.
5. **Production promotion:** separate approval and deploy decision.
6. **Observed feedback:** production failures become candidate regression cases, not automatic live edits.

### 8.2 Local chatbot testing screen

`/studio/test-lab` is a two-column development workspace: a chat card on the left and a response inspector on the right. At narrow widths, the cards stack. The Agents screen and Studio overview link to it; the desktop lifecycle navigation marks it as active. Mobile users enter through the Agents link while lifecycle navigation is compacted.

- A clear `Local simulation` label appears above the fold and the chat header says `Ready to test` only while the development server can accept requests. Production renders a disabled composer and the test endpoint returns 404.
- The empty chat state proposes four domain questions. Selecting one sends the same request as the composer. Enter submits, Shift+Enter inserts a newline, and reset cancels an in-flight request and clears the tab-local transcript.
- User and assistant turns remain readable as a conversation. A pending indicator, recoverable error with retry, and response timestamp give immediate feedback. The message list scrolls internally without moving the document on first render.
- The inspector follows the latest reply: disposition, language, policy version, knowledge release, latency, approved fact IDs, and safety flags. Evidence is coupled to the visible answer, not a decorative score.
- The endpoint uses the real local retrieval and deterministic policy for a website-channel question. Each message is independent; the transcript is only in browser memory. No model call, session memory, lead, CRM write, or deployed-agent claim is implied.
- Keep keyboard, focus, status text, `role="log"`, live updates, and a labelled composer. No document-level overflow at 320, 390, 768, 1024, or 1440 px.

### 8.3 Version-pinned future testing

When authenticated editor APIs exist, testing should open as a right-side panel or adjacent workspace. It should preserve the selected agent/version and provide tabs for:

- Text conversation.
- Channel/voice preview where relevant.
- Saved scenarios.
- Batch history.
- Debug evidence.

The panel must display the exact version under test. A test started against a draft must never silently move to the latest version.

### 8.4 AI-proposed changes

Future automated optimization proposals use this pattern:

- Current and proposed values are visible together.
- Every changed path can be accepted or rejected independently.
- The resulting accepted set creates a new draft snapshot.
- Undo operates only on the draft proposal, never on published history.
- Approval and deployment remain separate human-governed actions.

## 9. Visual language

### 9.1 Brand expression

- Navigation and immutable evidence use deep navy surfaces.
- Gold indicates Aureum identity, selected navigation, evidence, or controlled attention.
- Green indicates verified success.
- Blue indicates informational or environment context.
- Violet indicates gated or controlled future state.
- Amber indicates warning or incomplete readiness.
- Red is reserved for destructive risk, failure, or incident states.

Do not adopt Retell's palette, logo treatment, type styling, or exact component geometry.

### 9.2 Typography

- Display typeface: page titles, major panel titles, and high-value numbers.
- Sans serif: navigation, tables, controls, metadata, and body content.
- Monospace: stable identifiers, versions, checksums, permissions, and field paths.
- Uppercase micro-labels use generous tracking and should remain short.
- Small text must remain readable; never rely on low contrast to create hierarchy.

### 9.3 Surfaces and depth

- Use a light warm canvas for the application background.
- Default panels use warm white, a thin neutral border, and restrained shadow.
- Dark panels are reserved for identity, immutable snapshots, audit evidence, or operational focus.
- Avoid stacking shadows, gradients, and glow on every card.
- Decorative glows are non-interactive, `aria-hidden`, and cannot reduce contrast.

### 9.4 Status badges

Badges should be compact, text-backed, and never color-only. Recommended vocabulary:

- `Local gate passed`
- `Local candidate`
- `Simulated`
- `Pending approval`
- `Approved`
- `Published`
- `Not deployed`
- `Identity gated`
- `Staging not connected`
- `Production blocked`

Avoid ambiguous labels such as `Active` when the precise meaning could be agent lifecycle, version state, tag assignment, or channel health.

## 10. Responsive behavior

| Breakpoint | Required behavior |
|---|---|
| Above 1260 px | Full navigation labels; two-column operational workspaces; six-step governance rail |
| 1040–1260 px | Compact sidebar; stack primary agent/detail/runtime workspaces; governance rail becomes 3×2 |
| 820–1040 px | Top mobile navigation; evidence banner becomes two columns; readiness rail becomes 2×2 |
| 640–820 px | Hero actions stack; tables remain locally scrollable; lower-priority utilities hide |
| 320–640 px | One-column evidence, dependency, limits, comparison, readiness, invariants, and rollback patterns |

Responsive acceptance rules:

- No document-level horizontal scroll at 320, 390, 768, 1024, or 1440 px.
- Tables may scroll only within `.tableShell`.
- Long IDs, versions, and checksums truncate or wrap within their own component.
- Four primary mobile navigation icons remain visible and targetable.
- Governance connectors must match the actual grid direction.
- Disabled actions remain understandable when adjacent helper text reflows.

## 11. Accessibility and interaction contract

- Preserve a skip link and `main#main-content`.
- Use one page-level `h1`; section headings follow a logical hierarchy.
- Native tables use header cells, scopes, and accessible labels.
- Statuses include readable text; icons are supplementary.
- Disabled controls reference the reason with `aria-describedby` or use a non-action locked treatment.
- Visible focus indicators meet contrast requirements.
- Reduced-motion preferences disable decorative movement.
- Dark-panel secondary text must meet WCAG AA contrast for its size.
- Never require hover to reveal critical version, approval, or deployment truth.
- Touch targets should remain usable when labels are hidden in compact navigation.

## 12. Content and state-writing rules

### 12.1 Truth hierarchy

Use these terms precisely:

- **Local fixture:** in-memory or local verification data.
- **Simulation:** a controlled test, not real traffic.
- **Staging:** an authenticated non-production deployment environment.
- **Production:** a live traffic environment.
- **Published:** an immutable version state; it does not necessarily mean deployed.
- **Deployed:** an environment-and-channel tag points to that version.
- **Pinned:** a conversation stores the exact deployment identity used at start.

### 12.2 Empty states

An operational empty state should explain:

1. What is absent.
2. Why it is absent.
3. What evidence or prerequisite enables it.
4. Whether any action is currently safe.

Example: `No live rollback evidence yet. Rollback becomes available only after a published version has real deployment history for the same agent, environment, and channel.`

### 12.3 Prohibited claims

Do not display or imply:

- A live registry when only local fixtures exist.
- A staging deployment when only a test gate ran.
- A production tag without authenticated deployment evidence.
- A real actor name when the value is a test fixture.
- A rollback capability without a previously deployed published version.
- A functional control when the required identity, database, or API is unavailable.

## 13. Component and CSS implementation map

Shared primitives:

- `DashboardShell`
- `PageEyebrow`
- `SectionHeading`
- `Icon`
- `.metricGrid`
- `.surfacePanel`
- `.statusBadge`
- `.tableShell`
- `.dataTable`
- `.governanceTimeline`

Agent-specific patterns:

- `.agentEvidenceBanner`
- `.agentWorkspaceGrid`
- `.agentRegistryCard`
- `.deploymentMatrix`
- `.agentVersionTable`
- `.releaseReadinessRail`
- `.snapshotPanel`
- `.comparisonPanel`
- `.runtimeLimitsGrid`
- `.runtimePinPanel`
- `.agentGovernanceTimeline`
- `.agentInvariantGrid`
- `.rollbackEmptyState`
- `.testLabGrid`
- `.testChatPanel`
- `.testChatMessages`
- `.testEvidencePanel`

Implementation rules:

- Page rendering stays server-side until authenticated interaction requires a client boundary.
- Protected APIs are not called during static build.
- Screen fixtures are derived from real schemas and clearly labelled.
- Component-local overflow is preferred to page-level clipping.
- Responsive rules live with the global breakpoint system to avoid conflicting one-off behavior.

## 14. Screen review checklist

### Information architecture

- [ ] The primary work object is obvious.
- [ ] Live, local, simulated, and blocked states cannot be confused.
- [ ] The release lifecycle is visible without opening documentation.
- [ ] Repeated records use a table or comparable dense structure.
- [ ] Risky actions show their prerequisites.

### Visual quality

- [ ] One panel is visually dominant in each major section.
- [ ] Typography hierarchy is clear without excessive size changes.
- [ ] Gold is used as an accent, not a fill on every component.
- [ ] Dark surfaces are reserved for identity or evidence.
- [ ] Long identifiers do not distort layout.

### Governance

- [ ] Version lineage is visible.
- [ ] Approval and deployment are separate.
- [ ] Exact environment/channel targeting is visible.
- [ ] Runtime identity is reproducible.
- [ ] Rollback is history-backed and reasoned.

### Responsive and accessible behavior

- [ ] 1440, 1024, 768, 390, and 320 px layouts pass.
- [ ] No document-level overflow exists.
- [ ] Tables scroll locally.
- [ ] Keyboard focus remains visible.
- [ ] Disabled actions have an accessible reason.
- [ ] Reduced-motion behavior is preserved.

## 15. Benchmark boundaries

The following may be adapted:

- Agent-first navigation.
- Stable version and environment context.
- Adjacent testing.
- Parallel draft lineage.
- Contextual change comparison.
- Environment-based promotion.
- Progressive testing and compact history tables.

The following must not be copied:

- Retell logos, icons, artwork, or screenshots.
- Exact color tokens, typography, spacing, or component shapes.
- Retell-specific proprietary labels where Aureum has a clearer domain term.
- A publish/promote model that weakens Aureum's maker-checker separation.

## 16. Official benchmark sources

- [Build a Retell agent: configuration overview](https://docs.retellai.com/build/overview) — agent inventory and configuration entry points.
- [Manage agent versions and environment tags in Retell AI](https://docs.retellai.com/agent/version) — drafts, published versions, lineage, and environment tags.
- [Compare agent versions on the canvas in Retell AI](https://docs.retellai.com/agent/version-comparison) — contextual, read-only change comparison.
- [Testing overview](https://docs.retellai.com/test/test-overview) — the progressive validation ladder.
- [Manually test your agent](https://docs.retellai.com/test/llm-playground) — in-editor LLM test-panel behavior.
- [Batch test your agent](https://docs.retellai.com/test/batch-test-simulation) — saved regression cases, batch history, and version-aware results.
- [Web call testing](https://docs.retellai.com/test/test-web) — adjacent channel and audio testing.
- [Build and review agent changes with Retell AI Conductor](https://docs.retellai.com/conductor/build-and-refine) — current/proposed values, inline diffs, and explicit accept/reject review.
- [Retell platform changelog](https://www.retellai.com/changelog) — Agent Versioning 2.0 and the current product direction.
- [How to Test and Release Voice Agent Changes](https://www.retellai.com/learn/how-to-test-and-release-voice-agent-changes) — end-to-end test, release, monitor, and rollback workflow.
- [Retell website widget documentation](https://docs.retellai.com/deploy/chat-widget) — explicit agent-version targeting for deployed customer experiences.

These sources are evidence for interaction patterns only. Aureum's local contracts, permissions, lifecycle rules, and SQA gates remain authoritative for implementation.
