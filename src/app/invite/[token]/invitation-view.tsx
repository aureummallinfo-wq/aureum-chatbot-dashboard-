"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import styles from "./invitation.module.css";

type InviteStatus = "pending" | "expired" | "revoked" | "accepted";
type InvitePreview = { workspace: { name: string }; invitation: { email: string; role: "admin" | "member"; expiresAt: string; status: InviteStatus } };
type RequestError = { status: number; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function isPreview(value: unknown): value is InvitePreview {
  return isRecord(value) && isRecord(value.workspace) && typeof value.workspace.name === "string" &&
    isRecord(value.invitation) && typeof value.invitation.email === "string" &&
    (value.invitation.role === "admin" || value.invitation.role === "member") &&
    typeof value.invitation.expiresAt === "string" &&
    (value.invitation.status === "pending" || value.invitation.status === "expired" || value.invitation.status === "revoked" || value.invitation.status === "accepted");
}
async function requestError(response: Response, fallback: string): Promise<RequestError> {
  let message = fallback;
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === "string" && body.error.trim()) message = body.error;
  } catch {
    // Keep the status and fallback message if there is no JSON body.
  }
  return { status: response.status, message };
}
function asError(error: unknown, fallback: string): RequestError {
  return isRecord(error) && typeof error.message === "string"
    ? { status: typeof error.status === "number" ? error.status : 0, message: error.message }
    : { status: 0, message: fallback };
}
function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "the listed expiry" : new Intl.DateTimeFormat("en", { month: "long", day: "numeric", year: "numeric" }).format(date);
}
const inactiveText: Record<Exclude<InviteStatus, "pending">, string> = {
  expired: "This invitation expired. Ask a workspace owner or admin for a new link.",
  revoked: "This invitation has been revoked. Ask a workspace owner or admin for a new link.",
  accepted: "This invitation has already been used. Sign in to access your workspace.",
};

export function InvitationView({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [action, setAction] = useState<"accept" | "register" | null>(null);
  const [actionError, setActionError] = useState("");
  const [actionStatus, setActionStatus] = useState(0);

  const encodedToken = encodeURIComponent(token);
  const invitePath = `/invite/${encodedToken}`;
  const signInHref = `/login?next=${encodeURIComponent(invitePath)}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/invite/${encodedToken}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw await requestError(response, "The invitation could not be loaded.");
        const body: unknown = await response.json();
        if (!isPreview(body)) throw new Error("The invitation response was incomplete.");
        return body;
      })
      .then((body) => { if (!controller.signal.aborted) setPreview(body); })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPreview(null);
        setLoadError(asError(error, "The invitation could not be loaded. Check the link and try again.").message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [encodedToken, retry]);

  async function acceptExisting() {
    if (action || preview?.invitation.status !== "pending") return;
    setAction("accept");
    setActionError("");
    setActionStatus(0);
    try {
      const response = await fetch(`/api/invite/${encodedToken}/accept`, { method: "POST" });
      if (!response.ok) throw await requestError(response, "The invitation could not be accepted.");
      const body: unknown = await response.json();
      if (!isRecord(body) || typeof body.workspaceId !== "string") throw new Error("The acceptance response was incomplete. Sign in to check your workspace.");
      router.replace("/");
      router.refresh();
    } catch (error: unknown) {
      const issue = asError(error, "The invitation could not be accepted. Try again.");
      if (issue.status === 410) { setLoading(true); setPreview(null); setRetry((value) => value + 1); }
      else { setActionStatus(issue.status); setActionError(issue.status === 401 ? "Sign in with the invited email to accept this link." : issue.status === 503 ? "We could not confirm the result. Sign in to check your workspace before trying again." : issue.message); }
    } finally { setAction(null); }
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action || preview?.invitation.status !== "pending") return;
    if (password !== confirmPassword) {
      setActionError("Passwords do not match.");
      return;
    }
    setAction("register");
    setActionError("");
    setActionStatus(0);
    try {
      const response = await fetch(`/api/invite/${encodedToken}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: preview.invitation.email, password }),
      });
      if (!response.ok) throw await requestError(response, "Your account could not be created.");
      const body: unknown = await response.json();
      if (!isRecord(body) || typeof body.workspaceId !== "string") throw new Error("The registration response was incomplete. Sign in to check your workspace.");
      router.replace("/");
      router.refresh();
    } catch (error: unknown) {
      const issue = asError(error, "Your account could not be created. Try again.");
      if (issue.status === 410) { setLoading(true); setPreview(null); setRetry((value) => value + 1); }
      else { setActionStatus(issue.status); setActionError(issue.status === 503 ? "We could not confirm the result. If your account was created, sign in to check your workspace before trying again." : issue.message); }
    } finally { setAction(null); }
  }

  return (
    <main className={styles.page} id="main-content" tabIndex={-1}>
      <div className={styles.topBar}><Link className={styles.brand} href="/" aria-label="Aureum home"><BrandMark /><span><strong>Aureum</strong><small>AI Control Center</small></span></Link><Link className={styles.topSignIn} href={signInHref}>Already have an account? Sign in</Link></div>
      <div className={styles.layout}>
        <div className={styles.intro}>
          <span className={styles.eyebrow}>AUREUM WORKSPACE INVITATION</span>
          <h1>Build together.</h1>
          <p>Join your team’s AI workspace and work from one control center.</p>
          <div className={styles.introLine}><span aria-hidden="true">✓</span><span>One workspace for your team</span></div>
          <div className={styles.introLine}><span aria-hidden="true">✓</span><span>Your role is defined by the invitation</span></div>
        </div>
        <div className={styles.card}>
          {loading && <div className={styles.state} role="status" aria-live="polite"><span className={styles.spinner} aria-hidden="true" />Checking invitation…</div>}
          {!loading && loadError && <div className={styles.state} role="alert"><span className={styles.stateGlyph}>!</span><h2>Invitation unavailable</h2><p>{loadError}</p><button className={styles.secondaryButton} type="button" onClick={() => { setLoading(true); setLoadError(""); setRetry((value) => value + 1); }}>Try again</button></div>}
          {!loading && preview && (
            <>
              <div className={styles.cardHeader}><span className={styles.mailGlyph} aria-hidden="true">✦</span><span className={styles.cardEyebrow}>You’re invited to</span><h2>{preview.workspace.name}</h2><p>Invitation for <strong>{preview.invitation.email}</strong></p></div>
              <div className={styles.details}><div><span>Workspace role</span><strong>{preview.invitation.role === "admin" ? "Admin" : "Member"}</strong></div><div><span>Expires</span><strong>{dateLabel(preview.invitation.expiresAt)}</strong></div></div>
              {preview.invitation.status !== "pending" ? <div className={styles.inactive} role="status"><strong>{preview.invitation.status.charAt(0).toUpperCase() + preview.invitation.status.slice(1)} invitation</strong><p>{inactiveText[preview.invitation.status]}</p><Link href="/login">Sign in</Link></div> : (
                <>
                  {actionError && <div className={styles.error} role="alert">{actionError}<Link href={actionStatus === 503 ? "/login" : signInHref}>{actionStatus === 503 ? "Sign in to check" : "Sign in"}</Link></div>}
                  <div className={styles.existing}><div><strong>Have an Aureum account?</strong><small>Sign in with the invited email, then accept.</small></div><button className={styles.secondaryButton} type="button" disabled={!!action} onClick={() => void acceptExisting()}>{action === "accept" ? "Accepting…" : "Accept invitation"}</button><Link href={signInHref}>Sign in first</Link></div>
                  <div className={styles.divider}><span>New to Aureum?</span></div>
                  <form className={styles.form} onSubmit={(event) => void register(event)}>
                    <h3>Create your account</h3>
                    <label htmlFor="invite-name">Your name</label><input id="invite-name" type="text" autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} disabled={!!action} />
                    <label htmlFor="invite-email">Invited email</label><input id="invite-email" type="email" value={preview.invitation.email} readOnly aria-describedby="email-note" /><small id="email-note">This invitation is linked to this email address.</small>
                    <label htmlFor="invite-password">Password</label><input id="invite-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} aria-describedby="password-hint" value={password} onChange={(event) => setPassword(event.target.value)} disabled={!!action} /><small id="password-hint">8–128 characters with a letter, number, and symbol.</small>
                    <label htmlFor="invite-confirm">Confirm password</label><input id="invite-confirm" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} disabled={!!action} />
                    <button className={styles.primaryButton} type="submit" disabled={!!action}>{action === "register" ? "Creating account…" : "Create account & join"}</button>
                  </form>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <p className={styles.footer}>Aureum AI Control Center</p>
    </main>
  );
}
