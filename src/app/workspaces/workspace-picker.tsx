"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import styles from "./workspaces.module.css";

type Workspace = { id: string; name: string; slug: string; role: "owner" | "admin" | "member" };
type WorkspaceList = { workspaces: Workspace[]; activeWorkspaceId: string | null };
type RequestError = { status: number; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function isWorkspaceList(value: unknown): value is WorkspaceList {
  return isRecord(value) && (typeof value.activeWorkspaceId === "string" || value.activeWorkspaceId === null) && Array.isArray(value.workspaces) &&
    value.workspaces.every((workspace) => isRecord(workspace) && typeof workspace.id === "string" && typeof workspace.name === "string" && typeof workspace.slug === "string" && (workspace.role === "owner" || workspace.role === "admin" || workspace.role === "member"));
}
async function requestError(response: Response, fallback: string): Promise<RequestError> {
  let message = fallback;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && body.error.trim()) message = body.error;
  } catch {
    // A status is still available when there is no JSON body.
  }
  return { status: response.status, message };
}
function asError(error: unknown): RequestError {
  return isRecord(error) && typeof error.message === "string"
    ? { status: typeof error.status === "number" ? error.status : 0, message: error.message }
    : { status: 0, message: "Workspaces could not be loaded. Check your connection and try again." };
}

export function WorkspacePicker() {
  const router = useRouter();
  const [list, setList] = useState<WorkspaceList | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<RequestError | null>(null);
  const [retry, setRetry] = useState(0);
  const [switching, setSwitching] = useState("");
  const [switchError, setSwitchError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard/workspaces", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw await requestError(response, "Your workspaces could not be loaded.");
        const body: unknown = await response.json();
        if (!isWorkspaceList(body)) throw new Error("Your workspace list returned an unexpected response.");
        return body;
      })
      .then((body) => { if (!controller.signal.aborted) setList(body); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setList(null);
        setLoadError(asError(error));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);

  async function selectWorkspace(workspaceId: string) {
    if (switching) return;
    if (list?.activeWorkspaceId === workspaceId) {
      router.replace("/");
      router.refresh();
      return;
    }
    setSwitching(workspaceId);
    setSwitchError("");
    try {
      const response = await fetch("/api/dashboard/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      if (!response.ok) throw await requestError(response, "This workspace could not be opened.");
      const body: unknown = await response.json();
      if (!isRecord(body) || body.workspaceId !== workspaceId) throw new Error("The workspace switch response was incomplete. Try again.");
      router.replace("/");
      router.refresh();
    } catch (error: unknown) {
      setSwitchError(asError(error).message);
      setSwitching("");
    }
  }

  return (
    <main className={styles.page} id="main-content" tabIndex={-1}>
      <div className={styles.topBar}><Link href="/" className={styles.brand} aria-label="Aureum home"><BrandMark /><span><strong>Aureum</strong><small>AI Control Center</small></span></Link><Link href="/login" className={styles.signIn}>Sign in with another account</Link></div>
      <section className={styles.panel} aria-labelledby="workspaces-title">
        <span className={styles.eyebrow}>YOUR WORKSPACES</span>
        <h1 id="workspaces-title">Choose a workspace</h1>
        <p className={styles.intro}>Select a workspace you have access to. Your dashboard will open with that team’s data.</p>
        {loading && <div className={styles.state} role="status" aria-live="polite"><span className={styles.spinner} aria-hidden="true" />Loading workspaces…</div>}
        {!loading && loadError && <div className={styles.state} role="alert"><strong>Workspaces unavailable</strong><p>{loadError.status === 401 ? "Your session has expired. Sign in to continue." : loadError.message}</p><div className={styles.actions}>{loadError.status === 401 && <Link href="/login" className={styles.primaryButton}>Sign in</Link>}<button type="button" className={styles.secondaryButton} onClick={() => { setLoading(true); setLoadError(null); setList(null); setRetry((value) => value + 1); }}>Try again</button></div></div>}
        {!loading && list && list.workspaces.length === 0 && <div className={styles.state} role="status"><strong>No workspace access</strong><p>Your account is not currently a member of a workspace. Ask a workspace owner for an invitation link.</p></div>}
        {!loading && list && list.workspaces.length > 0 && <div className={styles.list}>{list.workspaces.map((workspace) => <div className={styles.workspace} key={workspace.id}><span className={styles.avatar} aria-hidden="true">{workspace.name.slice(0, 1).toUpperCase()}</span><div className={styles.identity}><strong>{workspace.name}</strong><span>{workspace.role.charAt(0).toUpperCase() + workspace.role.slice(1)} · {workspace.slug}</span></div>{workspace.id === list.activeWorkspaceId && <span className={styles.active}>Current</span>}<button className={styles.primaryButton} type="button" disabled={!!switching} onClick={() => void selectWorkspace(workspace.id)}>{switching === workspace.id ? "Opening…" : "Open"}</button></div>)}</div>}
        {switchError && <div className={styles.error} role="alert">{switchError}</div>}
      </section>
      <p className={styles.footer}>Aureum AI Control Center</p>
    </main>
  );
}
