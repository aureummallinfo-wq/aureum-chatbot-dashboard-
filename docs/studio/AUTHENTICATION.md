# AI Studio Authentication

## Current local boundary

Internal Studio APIs accept a bearer key beginning with `aureum_admin_`. The database stores only its SHA-256 hash. Keys are principal-specific, expiring, and revocable. The bootstrap key expires after 30 days and is intended only for controlled API/CLI activation or emergency recovery.

Never paste an administrator key into `/studio`, client JavaScript, browser storage, screenshots, issue trackers, or source control. The shell intentionally contains no key input.

For the first controlled bootstrap, set `STUDIO_BOOTSTRAP_EMAIL` and `STUDIO_BOOTSTRAP_DISPLAY_NAME` only in the authorized administrator shell alongside the migration-owner URL, run `npm run studio:bootstrap`, capture the displayed key in the approved secret manager, then clear those temporary variables and terminal history. The script refuses to run after any principal exists.

## Browser activation requirement

Before interactive Studio controls are enabled:

1. Select an approved hosted identity provider or enterprise SSO with MFA and session management.
2. Verify its server-side session on every protected request.
3. Bind the provider and immutable provider subject to exactly one active Studio principal. Do not authorize by mutable email alone.
4. Continue to apply the local role-to-permission map after authentication.
5. Protect state-changing browser requests against cross-site request forgery and require same-origin HTTPS.
6. Record login, logout, denied access, role changes, key issue/revocation, and session-security events in the approved security audit destination.
7. Revoke the bootstrap key after named administrators can sign in and the recovery process is tested.

Do not create a local password database, custom session-token format, or hand-rolled browser JWT flow. Identity-provider selection and account provisioning are external decisions, so Goal 11 remains In progress.
