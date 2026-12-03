import Link from "next/link";
import { ChatTestWidget } from "@/components/chat-test-widget";
import { DashboardShell, Icon, PageEyebrow } from "@/components/dashboard-shell";
import { getQaWorkspace } from "@/lib/qa/workspace";
import styles from "./test-lab.module.css";

export const dynamic = "force-dynamic";

export default async function TestLabPage() {
  const qa = await getQaWorkspace();
  const passRate = Math.round(qa.report.passRate * 100);

  return (
    <DashboardShell active="testlab">
      <main id="main-content" className={`pageContent ${styles.page}`} tabIndex={-1}>
        <header className={styles.hero}>
          <div>
            <PageEyebrow>AI Studio / Test Lab</PageEyebrow>
            <h1>Test the Aureum assistant</h1>
            <p>Preview the live widget response in English, Urdu, or Roman Urdu. Each question runs as an isolated turn without creating a lead.</p>
          </div>
          <div className={styles.heroActions}>
            <Link className="button buttonSecondary" href="/studio/system-prompt">Edit prompt</Link>
            <Link className="button buttonSecondary" href="/studio/knowledge">Manage knowledge <Icon name="arrow" size={15} /></Link>
          </div>
        </header>

        <ChatTestWidget />

        <section className={styles.reference} aria-labelledby="reference-heading">
          <div className={styles.referenceHeading}>
            <div>
              <span className={styles.eyebrow}>Bundled reference suite</span>
              <h2 id="reference-heading">Policy checks</h2>
              <p>Deterministic local scenarios check the bundled answer policy. These results do not evaluate the configured AI provider or approve a production release.</p>
            </div>
            <span className={styles.referenceBadge}>Reference only</span>
          </div>
          <dl className={styles.referenceStats}>
            <div><dt>Personas</dt><dd>{qa.personaCount}</dd></div>
            <div><dt>Scenarios</dt><dd>{qa.report.totals.scenarios}</dd></div>
            <div><dt>Behavioral pass</dt><dd>{passRate}%</dd></div>
            <div><dt>Live writes</dt><dd>{qa.report.externalWrites.live}</dd></div>
          </dl>
          <details className={styles.referenceDetails}>
            <summary>View reference scenario results <Icon name="arrow" size={15} /></summary>
            <ul>
              {qa.report.results.map((result) => (
                <li key={result.scenarioId}>
                  <div>
                    <strong>{result.title}</strong>
                    <span>{result.persona} · {result.passedRepetitions}/{result.repetitions} repetitions</span>
                  </div>
                  <span className={result.passed ? styles.referencePass : styles.referenceFail}>{result.passed ? "Passed" : "Failed"}</span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      </main>
    </DashboardShell>
  );
}
