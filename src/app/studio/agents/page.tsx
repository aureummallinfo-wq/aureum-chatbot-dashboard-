import Link from "next/link";
import { DashboardShell, Icon, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { AGENT_REGISTRY_VERSION, AgentVersionSnapshotSchema } from "@/lib/agents/contracts";
import { contentChecksum } from "@/lib/studio/service";

const snapshotV1 = AgentVersionSnapshotSchema.parse({
  responsePolicyVersion: "aureum-response-policy.v1",
  knowledgeReleaseVersion: "aureum-kb-v1",
  flowVersion: "aureum-flow-placeholder.v1",
  allowedTools: [],
  modelPolicy: {
    provider: "openai",
    model: "approved-model",
    temperature: 0.2,
    deterministicFallback: true,
  },
  evaluationSuiteVersion: "aureum-multilingual-eval.v1",
  runtimeLimits: {
    maxTurnDurationMs: 8_000,
    maxConversationMinutes: 30,
    maxConcurrentTurns: 20,
    maxToolCallsPerTurn: 3,
  },
  channels: ["website"],
});

const snapshotV2 = AgentVersionSnapshotSchema.parse({
  ...snapshotV1,
  flowVersion: "aureum-flow-placeholder.v2",
});

const checksumV1 = contentChecksum(snapshotV1);
const checksumV2 = contentChecksum(snapshotV2);

const metrics = [
  { label: "Governance checks", value: "12 / 12", note: "Local agent gate passed", icon: "quality", tone: "emerald" },
  { label: "Snapshot groups", value: "7", note: "Pinned as one release unit", icon: "database", tone: "gold" },
  { label: "Environments", value: "2", note: "Staging and production contracts", icon: "deploy", tone: "blue" },
  { label: "Production tags", value: "0", note: "Correct until activation evidence", icon: "lock", tone: "violet" },
] as const;

const deployments = [
  { channel: "Website", staging: "Local gate simulation", production: "Not deployed", state: "fixture" },
  { channel: "WhatsApp", staging: "Not deployed", production: "Not deployed", state: "empty" },
  { channel: "Messenger", staging: "Not deployed", production: "Not deployed", state: "empty" },
  { channel: "Instagram", staging: "Not deployed", production: "Not deployed", state: "empty" },
] as const;

const versions = [
  {
    version: "aureum-concierge.1",
    status: "Published in local gate",
    source: "Baseline snapshot",
    scope: "Baseline snapshot",
    approval: "Independent approver fixture",
    deployment: "Staging / website simulation",
    checksum: checksumV1,
    tone: "statusSuccess",
  },
  {
    version: "aureum-concierge.2",
    status: "Draft fixture",
    source: "From aureum-concierge.1",
    scope: "flowVersion only",
    approval: "Not submitted",
    deployment: "None",
    checksum: checksumV2,
    tone: "statusGold",
  },
] as const;

const snapshotDependencies = [
  ["Response policy", snapshotV1.responsePolicyVersion],
  ["Knowledge release", snapshotV1.knowledgeReleaseVersion],
  ["Conversation flow", snapshotV1.flowVersion],
  ["Evaluation suite", snapshotV1.evaluationSuiteVersion],
  ["Model provider", snapshotV1.modelPolicy.provider],
  ["Approved model", snapshotV1.modelPolicy.model],
  ["Temperature", String(snapshotV1.modelPolicy.temperature)],
  ["Allowed tools", "None in fixture"],
] as const;

const governanceSteps = [
  { step: "01", title: "Draft", detail: "agents.write", icon: "document", complete: true },
  { step: "02", title: "Submit", detail: "Request review", icon: "arrow", complete: true },
  { step: "03", title: "Approve", detail: "Separate principal", icon: "quality", complete: true },
  { step: "04", title: "Deploy", detail: "agents.deploy", icon: "deploy", complete: true },
  { step: "05", title: "Runtime pin", detail: "Exact snapshot", icon: "lock", complete: true },
  { step: "06", title: "Rollback", detail: "History-backed", icon: "audit", complete: false },
] as const;

export default function AgentsPage() {
  return (
    <DashboardShell active="studio">
      <main id="main-content" className="pageContent agentsPageContent" tabIndex={-1}>
        <section className="pageHero agentsPageHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Governed agent registry</PageEyebrow>
            <h1>Pin every customer conversation to an exact, approved intelligence snapshot.</h1>
            <p>
              Policy, knowledge, flow, model, evaluation, tools, channels, and runtime limits move
              together—so every Aureum answer can be reproduced, compared, audited, and safely rolled back.
            </p>
          </div>
          <div className="pageHeroActions">
            <button aria-describedby="create-agent-reason" className="button buttonPrimary" type="button" disabled><Icon name="agent" size={16} /> Create agent</button>
            <span className="statusBadge statusGold" id="create-agent-reason"><span />Identity gated</span>
          </div>
        </section>

        <section className="agentEvidenceBanner" aria-labelledby="agent-evidence-heading">
          <span className="agentEvidenceIcon"><Icon name="shield" size={21} /></span>
          <div>
            <p>Verified local evidence</p>
            <h2 id="agent-evidence-heading">The complete agent lifecycle passed 12 of 12 governance checks.</h2>
            <span>This is an in-memory verification fixture—not a live staging registry or production deployment.</span>
          </div>
          <div className="agentEvidenceStates"><span className="statusBadge statusSuccess"><span />Local gate passed</span><span className="statusBadge statusNeutral"><span />Staging not connected</span></div>
        </section>

        <section className="metricGrid" aria-label="Agent registry quality summary">
          {metrics.map((metric) => (
            <article className="metricCard" key={metric.label}>
              <div className={`metricIcon metricIcon-${metric.tone}`}><Icon name={metric.icon} size={20} /></div>
              <div className="metricValue">{metric.value}</div>
              <h2>{metric.label}</h2>
              <p>{metric.note}</p>
            </article>
          ))}
        </section>

        <section className="agentWorkspaceGrid" aria-label="Agent registry workspace">
          <article className="agentRegistryCard">
            <div aria-hidden="true" className="agentRegistryGlow" />
            <div className="agentRegistryTop">
              <span className="agentAvatar"><Icon name="agent" size={24} /></span>
              <span className="statusBadge statusOnDark"><span />Local candidate</span>
            </div>
            <p className="agentRegistryLabel">Aureum agent identity</p>
            <h2>Aureum Website Concierge</h2>
            <code>aureum-website-concierge</code>
            <p className="agentRegistryDescription">Governed multilingual retail concierge for website intake, qualification, grounded project guidance, and CRM delivery.</p>
            <div className="agentTags"><span>Website</span><span>AI only</span><span>Runtime pin ready</span></div>
            <dl className="agentRegistryDetails">
              <div><dt>Registry contract</dt><dd title={AGENT_REGISTRY_VERSION}>{AGENT_REGISTRY_VERSION}</dd></div>
              <div><dt>Lifecycle evidence</dt><dd>Verified locally</dd></div>
              <div><dt>Live database state</dt><dd>Not connected</dd></div>
              <div><dt>Production deployment</dt><dd>None</dd></div>
            </dl>
          </article>

          <div className="surfacePanel deploymentPanel">
            <SectionHeading eyebrow="Environment tags" title="Deployment matrix" description="Each channel resolves one independent environment pointer." action={<span className="statusBadge statusNeutral"><span />No live tags</span>} headingId="deployment-heading" />
            <div className="deploymentMatrix tableShell">
              <table className="dataTable" aria-labelledby="deployment-heading">
                <thead><tr><th scope="col">Channel</th><th scope="col">Staging</th><th scope="col">Production</th></tr></thead>
                <tbody>
                  {deployments.map((deployment) => (
                    <tr key={deployment.channel}>
                      <td><div className="deploymentChannel"><span><Icon name={deployment.channel === "Website" ? "globe" : "integration"} size={15} /></span><strong>{deployment.channel}</strong></div></td>
                      <td><span className={`statusBadge ${deployment.state === "fixture" ? "statusGold" : "statusNeutral"}`}><span />{deployment.staging}</span></td>
                      <td><span className="statusBadge statusNeutral"><span />{deployment.production}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="failClosedNotice"><Icon name="lock" size={17} /><p><strong>Runtime fails closed</strong><span>If an environment and channel tag is missing, no mutable draft or fallback agent is silently selected.</span></p></div>
          </div>
        </section>

        <section className="contentSection" aria-labelledby="versions-heading">
          <SectionHeading eyebrow="Immutable versions" title="Version registry" description="Two contract-valid snapshots from the local governance fixture." action={<span className="sectionMeta">Checksums verified</span>} headingId="versions-heading" />
          <div className="tableShell">
            <table className="dataTable agentVersionTable" aria-label="Agent version registry">
              <thead><tr><th scope="col">Version</th><th scope="col">Status</th><th scope="col">Lineage</th><th scope="col">Changed scope</th><th scope="col">Approval</th><th scope="col">Deployment</th><th scope="col" className="alignRight">Checksum</th></tr></thead>
              <tbody>
                {versions.map((version) => (
                  <tr key={version.version}>
                    <td><div className="versionIdentity"><span><Icon name="document" size={15} /></span><div><strong>{version.version}</strong><small>Local gate evidence</small></div></div></td>
                    <td><span className={`statusBadge ${version.tone}`}><span />{version.status}</span></td>
                    <td>{version.source}</td>
                    <td><code>{version.scope}</code></td>
                    <td>{version.approval}</td>
                    <td>{version.deployment}</td>
                    <td className="alignRight"><code title={version.checksum}>{version.checksum.slice(0, 12)}…</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="releaseReadinessRail" aria-labelledby="release-readiness-heading">
          <div className="releaseReadinessLead">
            <PageEyebrow>Release readiness</PageEyebrow>
            <h2 id="release-readiness-heading">Evidence before promotion</h2>
          </div>
          <div className="releaseReadinessItem releaseReadinessComplete"><span><Icon name="check" size={15} /></span><p><small>01 · Snapshot</small><strong>Contract valid</strong><em>Schema parsed</em></p></div>
          <div className="releaseReadinessItem releaseReadinessComplete"><span><Icon name="quality" size={15} /></span><p><small>02 · Regression</small><strong>12 / 12 passed</strong><em>Local gate</em></p></div>
          <div className="releaseReadinessItem releaseReadinessFixture"><span><Icon name="test" size={15} /></span><p><small>03 · Channel test</small><strong>Website only</strong><em>Simulated</em></p></div>
          <div className="releaseReadinessItem releaseReadinessBlocked"><span><Icon name="lock" size={15} /></span><p><small>04 · Promotion</small><strong>Production blocked</strong><em>Identity + staging</em></p></div>
        </section>

        <section className="agentTestInvitation" aria-labelledby="agent-test-heading">
          <div className="agentTestInvitationIcon"><Icon name="test" size={22} /></div>
          <div><PageEyebrow>Interactive validation</PageEyebrow><h2 id="agent-test-heading">Try the Aureum Concierge in real time.</h2><p>Send questions to the local knowledge and policy engine. Inspect approved facts, safety signals, language, and response time beside the conversation.</p></div>
          <Link className="button buttonPrimary" href="/studio/test-lab">Open Test Lab <Icon name="arrow" size={16} /></Link>
        </section>

        <section className="agentDetailsGrid">
          <article className="snapshotPanel" aria-labelledby="snapshot-heading">
            <div className="snapshotPanelTop"><span className="panelIcon"><Icon name="lock" /></span><span className="statusBadge statusOnDark"><span />Immutable</span></div>
            <PageEyebrow>Version snapshot</PageEyebrow>
            <h2 id="snapshot-heading">Everything needed to reproduce one answer.</h2>
            <p className="snapshotLead">Fixture values are contract-valid examples, not live production configuration.</p>
            <div className="snapshotDependencyGrid">
              {snapshotDependencies.map(([label, value]) => <div key={label}><span>{label}</span><strong title={value}>{value}</strong></div>)}
            </div>
            <div className="snapshotChecksum"><span>SHA-256</span><code title={checksumV1}>{checksumV1}</code></div>
          </article>

          <article className="surfacePanel comparisonPanel" aria-labelledby="comparison-heading">
            <SectionHeading eyebrow="Exact comparison" title="One changed path" description="The registry compares normalized snapshots, not release-note prose." headingId="comparison-heading" />
            <div className="comparisonVersions"><div><small>Published fixture</small><strong>aureum-concierge.1</strong><code>{checksumV1.slice(0, 10)}…</code></div><span><Icon name="arrow" /></span><div><small>Draft fixture</small><strong>aureum-concierge.2</strong><code>{checksumV2.slice(0, 10)}…</code></div></div>
            <div className="changedField"><div><span>Changed path</span><code>flowVersion</code></div><div className="changedValues"><span><small>Previous</small><code>{snapshotV1.flowVersion}</code></span><Icon name="arrow" size={15} /><span><small>Candidate</small><code>{snapshotV2.flowVersion}</code></span></div></div>
            <div className="unchangedSummary"><span><Icon name="check" /></span><p><strong>All other snapshot fields are identical</strong><small>Policy, knowledge, tools, model, evaluation, limits, and channel remain unchanged.</small></p></div>
          </article>
        </section>

        <section className="runtimeGovernanceGrid">
          <article className="surfacePanel" aria-labelledby="runtime-heading">
            <SectionHeading eyebrow="Execution boundary" title="Runtime limits" description="Hard ceilings travel with the deployed snapshot." headingId="runtime-heading" />
            <div className="runtimeLimitsGrid">
              <div><span>Turn deadline</span><strong>{snapshotV1.runtimeLimits.maxTurnDurationMs.toLocaleString()} ms</strong><small>Maximum model and orchestration time</small></div>
              <div><span>Conversation limit</span><strong>{snapshotV1.runtimeLimits.maxConversationMinutes} min</strong><small>Maximum active session duration</small></div>
              <div><span>Concurrent turns</span><strong>{snapshotV1.runtimeLimits.maxConcurrentTurns}</strong><small>Bounded runtime concurrency</small></div>
              <div><span>Tool calls / turn</span><strong>{snapshotV1.runtimeLimits.maxToolCallsPerTurn}</strong><small>No unbounded action loops</small></div>
            </div>
          </article>
          <article className="surfacePanel runtimePinPanel" aria-labelledby="runtime-pin-heading">
            <SectionHeading eyebrow="Conversation evidence" title="Exact runtime pin" description="Every new conversation retains the deployed identity." headingId="runtime-pin-heading" />
            <div className="runtimePinEvidence"><span className="statusBadge statusGold"><span />Local gate evidence</span></div>
            <div className="runtimePinCode"><span>environment</span><strong>staging · simulated</strong><span>channel</span><strong>website</strong><span>agent</span><strong>aureum-website-concierge</strong><span>version</span><strong>aureum-concierge.1</strong><span>generation</span><strong>1 · simulated</strong><span>checksum</span><strong title={checksumV1}>{checksumV1.slice(0, 16)}…</strong></div>
            <p><Icon name="shield" size={16} /> Demonstrated by the local gate only; real staging evidence remains required.</p>
          </article>
        </section>

        <section className="contentSection governanceSection" aria-labelledby="agent-governance-heading">
          <SectionHeading eyebrow="Maker-checker lifecycle" title="No person controls the entire release" description="Creation, approval, deployment, runtime selection, and rollback remain separate evidence-bearing actions." headingId="agent-governance-heading" />
          <ol className="governanceTimeline agentGovernanceTimeline">
            {governanceSteps.map((item) => (
              <li className={item.complete ? "governanceComplete" : undefined} key={item.step}><span><Icon name={item.icon} /></span><div><small>Step {item.step}</small><h3>{item.title}</h3><p>{item.detail}</p></div></li>
            ))}
          </ol>
          <div className="agentInvariantGrid">
            <div><Icon name="users" /><p><strong>Independent approval</strong><span>The version creator cannot approve the same checksum.</span></p></div>
            <div><Icon name="shield" /><p><strong>Separated duties</strong><span>The release approver cannot deploy; the AI manager cannot approve.</span></p></div>
            <div><Icon name="lock" /><p><strong>Immutable evidence</strong><span>Snapshots, approvals, and deployment history cannot be rewritten.</span></p></div>
            <div><Icon name="audit" /><p><strong>Protected retirement</strong><span>An agent cannot retire while it owns an active deployment tag.</span></p></div>
          </div>
        </section>

        <section className="rollbackEmptyState" aria-labelledby="rollback-heading">
          <span><Icon name="audit" size={23} /></span>
          <div><PageEyebrow>Rollback history</PageEyebrow><h2 id="rollback-heading">No live rollback evidence yet.</h2><p>Rollback becomes available only after a published version has real deployment history for the same agent, environment, and channel. A concrete reason is mandatory and the next deployment generation is preserved.</p></div>
          <button aria-describedby="rollback-reason" className="button buttonSecondary" type="button" disabled>Review history</button>
          <span className="visuallyHidden" id="rollback-reason">No live deployment history exists yet.</span>
        </section>
      </main>
    </DashboardShell>
  );
}
