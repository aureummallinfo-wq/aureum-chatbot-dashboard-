import Link from "next/link";
import { DashboardShell, PageEyebrow } from "@/components/dashboard-shell";
import { SystemPromptEditor } from "./system-prompt-editor";
import styles from "./system-prompt.module.css";

export const dynamic = "force-dynamic";

export default function SystemPromptPage() {
  return (
    <DashboardShell active="studio">
      <main id="main-content" className={`pageContent ${styles.page}`} tabIndex={-1}>
        <Link className={styles.backLink} href="/studio">
          <span aria-hidden="true" className={styles.backIcon}>&larr;</span>
          AI Studio
        </Link>
        <header className={`pageHero ${styles.hero}`}>
          <div className="pageHeroCopy">
            <PageEyebrow>AI Studio / Configure</PageEyebrow>
            <h1>System prompt</h1>
            <p>Edit the instructions used by the customer chat widget.</p>
          </div>
        </header>
        <SystemPromptEditor />
      </main>
    </DashboardShell>
  );
}

