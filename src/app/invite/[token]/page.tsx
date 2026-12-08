"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

type InviteState =
  | { step: "loading" }
  | { step: "needs_authentication"; email: string; workspaceName: string }
  | { step: "needs_registration"; email: string; workspaceName: string; role: string }
  | { step: "accepted"; workspaceName: string }
  | { step: "error"; message: string };

export default function AcceptInvitePage() {
  const params = useParams();
  const router = useRouter();
  const token = params.token as string;
  const [state, setState] = useState<InviteState>({ step: "loading" });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const started = useRef(false);

  const acceptInvite = useCallback(async (extraFields?: { name: string; password: string }) => {
    setSubmitting(true);
    try {
      const res = await fetch("/api/dashboard/team/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...extraFields }),
      });
      const data = await res.json();

      if (data.needsRegistration) {
        setState({
          step: "needs_registration",
          email: data.email,
          workspaceName: data.workspaceName,
          role: data.role,
        });
        return;
      }

      if (data.needsAuthentication) {
        setState({
          step: "needs_authentication",
          email: data.email,
          workspaceName: data.workspaceName,
        });
        return;
      }

      if (data.accepted) {
        setState({ step: "accepted", workspaceName: data.workspaceName });
        setTimeout(() => router.push("/"), 2000);
        return;
      }

      setState({ step: "error", message: data.error || "Could not accept invitation." });
    } catch {
      setState({ step: "error", message: "Something went wrong. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }, [router, token]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void acceptInvite();
  }, [acceptInvite]);

  if (state.step === "loading") {
    return (
      <main className="authPage" id="main-content" tabIndex={-1}>
        <div className="authCard">
          <div className="authHeader">
            <div className="authLogo">A</div>
            <h1>Accepting invitation...</h1>
            <p>Please wait while we verify your invitation.</p>
          </div>
        </div>
      </main>
    );
  }

  if (state.step === "accepted") {
    return (
      <main className="authPage" id="main-content" tabIndex={-1}>
        <div className="authCard">
          <div className="authHeader">
            <div className="authLogo">A</div>
            <h1>Welcome!</h1>
            <p>You&apos;ve joined <strong>{state.workspaceName}</strong>. Redirecting to the dashboard...</p>
          </div>
        </div>
      </main>
    );
  }

  if (state.step === "needs_authentication") {
    return (
      <main className="authPage" id="main-content" tabIndex={-1}>
        <div className="authCard">
          <div className="authHeader">
            <div className="authLogo">A</div>
            <h1>Sign in to join</h1>
            <p>This invitation is for <strong>{state.email}</strong>. Sign in with that account, then reopen this invitation link.</p>
          </div>
          <div style={{ textAlign: "center", marginTop: "1rem" }}>
            <a href="/login" style={{ color: "var(--accent, #C8A951)" }}>Go to login</a>
          </div>
        </div>
      </main>
    );
  }

  if (state.step === "error") {
    return (
      <main className="authPage" id="main-content" tabIndex={-1}>
        <div className="authCard">
          <div className="authHeader">
            <div className="authLogo">A</div>
            <h1>Invitation issue</h1>
            <p>{state.message}</p>
          </div>
          <div style={{ textAlign: "center", marginTop: "1rem" }}>
            <a href="/login" style={{ color: "var(--accent, #C8A951)" }}>Go to login</a>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="authPage" id="main-content" tabIndex={-1}>
      <div className="authCard">
        <div className="authHeader">
          <div className="authLogo">A</div>
          <h1>Join {state.workspaceName}</h1>
          <p>Create your account to accept this invitation as <strong>{state.role}</strong>.</p>
        </div>
        <form
          className="authForm"
          onSubmit={(e) => {
            e.preventDefault();
            acceptInvite({ name, password });
          }}
        >
          <div className="authField">
            <label htmlFor="invite-email">Email</label>
            <input id="invite-email" type="email" value={state.email} disabled />
          </div>
          <div className="authField">
            <label htmlFor="invite-name">Full name</label>
            <input
              id="invite-name"
              type="text"
              placeholder="Your full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={80}
            />
          </div>
          <div className="authField">
            <label htmlFor="invite-password">Password</label>
            <input
              id="invite-password"
              type="password"
              placeholder="Min 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              maxLength={128}
            />
          </div>
          <button className="authSubmit" type="submit" disabled={submitting || !name.trim() || password.length < 8}>
            {submitting ? "Creating account..." : "Create account & join"}
          </button>
        </form>
      </div>
    </main>
  );
}

