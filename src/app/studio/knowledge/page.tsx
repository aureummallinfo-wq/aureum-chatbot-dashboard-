import Link from "next/link";
import { DashboardShell, PageEyebrow } from "@/components/dashboard-shell";
import { getWorkspace } from "@/lib/auth/workspace";
import { KnowledgeUpload } from "./knowledge-upload";
import styles from "./knowledge.module.css";

export const dynamic = "force-dynamic";

export default async function KnowledgePage() {
  const { role, userId } = await getWorkspace();
  const canManage = role === "owner" || role === "admin";
  return (
    <DashboardShell active="knowledge">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <header className={styles.hero}>
          <div>
            <PageEyebrow>AI Studio / Knowledge</PageEyebrow>
            <h1>Knowledge publishing</h1>
            <p>Control which verified source documents can inform your chatbot.</p>
          </div>
          <div className={styles.heroActions}>
            <Link className="button buttonSecondary" href="/studio">AI Studio</Link>
            {canManage && <a className="button buttonPrimary" href="#upload">Add document</a>}
          </div>
        </header>
        <KnowledgeUpload canManage={canManage} userId={userId} />
      </main>
    </DashboardShell>
  );
}
