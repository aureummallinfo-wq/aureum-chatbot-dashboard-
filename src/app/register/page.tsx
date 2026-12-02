"use client";

import { signup } from "@/app/actions/auth";
import { useActionState } from "react";
import Link from "next/link";

export default function RegisterPage() {
  const [state, action, pending] = useActionState(signup, undefined);

  return (
    <main className="authPage" id="main-content" tabIndex={-1}>
      <div className="authCard">
        <div className="authHeader">
          <div className="authLogo">A</div>
          <h1>Create your account</h1>
          <p>Get started with Aureum</p>
        </div>

        <form action={action} className="authForm">
          {state?.message && (
            <div aria-live="polite" className="authError" role="alert">{state.message}</div>
          )}

          <div className="authField">
            <label htmlFor="name">Full name</label>
            <input
              id="name"
              name="name"
              type="text"
              placeholder="Your full name"
              autoComplete="name"
              required
            />
            {state?.errors?.name && (
              <span className="authFieldError">{state.errors.name}</span>
            )}
          </div>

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
              placeholder="Min 8 chars, 1 letter, 1 number, 1 special"
              autoComplete="new-password"
              required
            />
            {state?.errors?.password && (
              <div className="authFieldError">
                <ul>
                  {state.errors.password.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <button className="authSubmit" disabled={pending} type="submit">
            {pending ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="authSwitch">
          Already have an account?{" "}
          <Link href="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
