"use client";

import { login } from "@/app/actions/auth";
import { useActionState } from "react";
import Link from "next/link";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);

  return (
    <main className="authPage" id="main-content" tabIndex={-1}>
      <div className="authCard">
        <div className="authHeader">
          <div className="authLogo">A</div>
          <h1>Welcome back</h1>
          <p>Sign in to your Aureum dashboard</p>
        </div>

        <form action={action} className="authForm">
          <input name="next" type="hidden" value={next} />
          {state?.message && (
            <div aria-live="polite" className="authError" role="alert">{state.message}</div>
          )}

          <div className="authField">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="you@company.com"
              autoComplete="email"
              required
            />
            {state?.errors?.email && (
              <span className="authFieldError">{state.errors.email}</span>
            )}
          </div>

          <div className="authField">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
            {state?.errors?.password && (
              <span className="authFieldError">{state.errors.password}</span>
            )}
          </div>

          <button className="authSubmit" disabled={pending} type="submit">
            {pending ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="authSwitch">
          {next ? "New to Aureum? " : "Don’t have an account? "}
          <Link href={next || "/register"}>{next ? "Review invitation" : "Create one"}</Link>
        </p>
      </div>
    </main>
  );
}
