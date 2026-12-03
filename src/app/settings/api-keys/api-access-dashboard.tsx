"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import { ApiKeysDashboard as ProviderConnections } from "./api-keys-dashboard";
import styles from "./api-access.module.css";

type ApiToken = {
  id: string;
  name: string;
  prefix: string;
  scope: "analytics:read";
  createdByName: string;
  creatorHasAccess: boolean;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  rotatedFromId: string | null;
};
type TokenList = { tokens: ApiToken[]; canManage: boolean };
type SecretResult = { token: ApiToken; secret: string };
type AccessTab = "tokens" | "providers";
type TokenStatus = "active" | "expiring" | "expired" | "creator_removed" | "revoked";
type TokenFilter = "all" | "active" | "expired" | "creator_removed" | "revoked";
type ExpiryDays = 30 | 90 | 365;
type Notice = { kind: "success" | "error"; text: string };

class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function isDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}
function isToken(value: unknown): value is ApiToken {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && typeof value.name === "string"
    && typeof value.prefix === "string" && value.scope === "analytics:read"
    && typeof value.createdByName === "string" && typeof value.creatorHasAccess === "boolean" && isDate(value.createdAt)
    && isDate(value.expiresAt)
    && (value.lastUsedAt === null || isDate(value.lastUsedAt))
    && (value.revokedAt === null || isDate(value.revokedAt))
    && (value.rotatedFromId === null || typeof value.rotatedFromId === "string");
}
function isList(value: unknown): value is TokenList {
  return isRecord(value) && typeof value.canManage === "boolean"
    && Array.isArray(value.tokens) && value.tokens.every(isToken);
}
function isSecretResult(value: unknown): value is SecretResult {
  return isRecord(value) && isToken(value.token) && typeof value.secret === "string" && value.secret.length > 0;
}
function messageFor(status: number, body: unknown): string {
  if (status === 401) return "Your session has expired. Sign in again to manage API access.";
  if (status === 403) return "Only workspace owners and admins can manage workspace tokens.";
  if (status === 503) return "Token storage is temporarily unavailable. Try again shortly.";
  if (isRecord(body) && typeof body.error === "string" && body.error.length > 0) return body.error;
  return "The request could not be completed. Please try again.";
}
async function request(url: string, init: RequestInit = {}): Promise<unknown> {
  const response = await fetch(url, { ...init, cache: "no-store" });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(response.status, messageFor(response.status, body));
  return body;
}
function expiryDate(days: ExpiryDays): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000 - (days === 365 ? 60_000 : 0)).toISOString();
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-PK", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi",
  }).format(new Date(value)) + " PKT";
}
function statusFor(token: ApiToken): TokenStatus {
  if (token.revokedAt) return "revoked";
  if (!token.creatorHasAccess) return "creator_removed";
  const remaining = Date.parse(token.expiresAt) - Date.now();
  if (remaining <= 0) return "expired";
  if (remaining <= 7 * 24 * 60 * 60 * 1000) return "expiring";
  return "active";
}
const statusLabels: Record<TokenStatus, string> = {
  active: "Active", expiring: "Expires soon", expired: "Expired", creator_removed: "Creator access removed", revoked: "Revoked",
};

export function ApiAccessDashboard() {
  const [tab, setTab] = useState<AccessTab>("tokens");
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<RequestError | null>(null);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState<TokenFilter>("all");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [name, setName] = useState("");
  const [createDays, setCreateDays] = useState<ExpiryDays>(90);
  const [rotateDays, setRotateDays] = useState<ExpiryDays>(90);
  const [rotationTarget, setRotationTarget] = useState<ApiToken | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ApiToken | null>(null);
  const [secret, setSecret] = useState<{ value: string; name: string; rotated: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const createDialog = useRef<HTMLDialogElement>(null);
  const rotateDialog = useRef<HTMLDialogElement>(null);
  const revokeDialog = useRef<HTMLDialogElement>(null);
  const secretDialog = useRef<HTMLDialogElement>(null);
  const tokensTab = useRef<HTMLButtonElement>(null);
  const providersTab = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const body = await request("/api/dashboard/api-tokens", { signal: controller.signal });
        if (!isList(body)) throw new RequestError(502, "The token list returned an incomplete response.");
        if (!controller.signal.aborted) {
          setTokens(body.tokens);
          setCanManage(body.canManage);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setTokens([]);
          setCanManage(false);
          setLoadError(cause instanceof RequestError ? cause : new RequestError(0, "Tokens could not be loaded. Please try again."));
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (secret && !secretDialog.current?.open) secretDialog.current?.showModal();
  }, [secret]);

  function changeTab(next: AccessTab) {
    setTab(next);
    setNotice(null);
  }
  function tabKeyboard(event: KeyboardEvent<HTMLButtonElement>, current: AccessTab) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? "tokens" : event.key === "End" ? "providers" : current === "tokens" ? "providers" : "tokens";
    changeTab(next);
    (next === "tokens" ? tokensTab : providersTab).current?.focus();
  }
  function openCreate() {
    setActionError("");
    setName("");
    setCreateDays(90);
    createDialog.current?.showModal();
  }
  function openRotate(token: ApiToken) {
    setActionError("");
    setRotationTarget(token);
    setRotateDays(90);
    rotateDialog.current?.showModal();
  }
  function openRevoke(token: ApiToken) {
    setActionError("");
    setRevokeTarget(token);
    revokeDialog.current?.showModal();
  }
  function reveal(value: string, tokenName: string, rotated: boolean) {
    setCopied(false);
    setSecret({ value, name: tokenName, rotated });
  }
  async function createToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setActionError("Enter a name between 2 and 80 characters.");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      const body = await request("/api/dashboard/api-tokens", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: trimmed, scope: "analytics:read", expiresAt: expiryDate(createDays) }),
      });
      if (!isSecretResult(body)) throw new Error("The new token response was incomplete.");
      setTokens((current) => [body.token, ...current]);
      createDialog.current?.close();
      setNotice({ kind: "success", text: "Token created. Store the secret now; it cannot be shown again." });
      reveal(body.secret, body.token.name, false);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Token could not be created.");
    } finally {
      setBusy(false);
    }
  }
  async function rotateToken() {
    if (!rotationTarget || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const body = await request("/api/dashboard/api-tokens/" + encodeURIComponent(rotationTarget.id) + "/rotate", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ expiresAt: expiryDate(rotateDays) }),
      });
      if (!isSecretResult(body)) throw new Error("The replacement token response was incomplete.");
      setTokens((current) => [body.token, ...current]);
      rotateDialog.current?.close();
      setRotationTarget(null);
      setNotice({ kind: "success", text: "Replacement created. Revoke the previous token after updating your integration." });
      reveal(body.secret, body.token.name, true);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Token could not be rotated.");
    } finally {
      setBusy(false);
    }
  }
  async function revokeToken() {
    if (!revokeTarget || busy) return;
    setBusy(true);
    setActionError("");
    try {
      const body = await request("/api/dashboard/api-tokens/" + encodeURIComponent(revokeTarget.id), { method: "DELETE" });
      if (!isRecord(body) || !isToken(body.token)) throw new Error("The revocation response was incomplete.");
      const updated = body.token;
      setTokens((current) => current.map((token) => token.id === updated.id ? updated : token));
      revokeDialog.current?.close();
      setRevokeTarget(null);
      setNotice({ kind: "success", text: "Token revoked. Requests using it are rejected immediately." });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Token could not be revoked.");
    } finally {
      setBusy(false);
    }
  }
  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.value);
      setCopied(true);
    } catch {
      setCopied(false);
      setActionError("Clipboard access failed. Select the token and copy it manually.");
    }
  }
  async function copyExample() {
    const example = "curl \"" + window.location.origin + "/api/v1/analytics?windowDays=30\" -H \"Authorization: Bearer <workspace-api-token>\"";
    try {
      await navigator.clipboard.writeText(example);
      setNotice({ kind: "success", text: "Request example copied. Replace the placeholder with your token." });
    } catch {
      setNotice({ kind: "error", text: "Clipboard access failed. Select and copy the request manually." });
    }
  }

  const active = tokens.filter((token) => ["active", "expiring"].includes(statusFor(token))).length;
  const expiring = tokens.filter((token) => statusFor(token) === "expiring").length;
  const revoked = tokens.filter((token) => statusFor(token) === "revoked").length;
  const accessRemoved = tokens.filter((token) => statusFor(token) === "creator_removed").length;
  const query = search.trim().toLowerCase();
  const visible = tokens.filter((token) => {
    const status = statusFor(token);
    if (filter === "active" && status !== "active" && status !== "expiring") return false;
    if (filter === "expired" && status !== "expired") return false;
    if (filter === "creator_removed" && status !== "creator_removed") return false;
    if (filter === "revoked" && status !== "revoked") return false;
    return !query || [token.name, token.prefix, token.createdByName].some((value) => value.toLowerCase().includes(query));
  });
  const requestExample = "GET /api/v1/analytics?windowDays=30\nAuthorization: Bearer <workspace-api-token>";

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <PageEyebrow>WORKSPACE SETTINGS</PageEyebrow>
          <h1>API access</h1>
          <p>Issue scoped workspace tokens and check shared provider connections.</p>
        </div>
        {tab === "tokens" && canManage && !loading && !loadError && (
          <button type="button" className={styles.primary} onClick={openCreate}><Icon name="key" size={16} /> Create token</button>
        )}
      </header>

      <div className={styles.tabs} role="tablist" aria-label="API access areas">
        <button ref={tokensTab} id="tokens-tab" type="button" role="tab" aria-controls="tokens-panel"
          aria-selected={tab === "tokens"} tabIndex={tab === "tokens" ? 0 : -1}
          onKeyDown={(event) => tabKeyboard(event, "tokens")} onClick={() => changeTab("tokens")}>
          Workspace tokens
        </button>
        <button ref={providersTab} id="providers-tab" type="button" role="tab" aria-controls="providers-panel"
          aria-selected={tab === "providers"} tabIndex={tab === "providers" ? 0 : -1}
          onKeyDown={(event) => tabKeyboard(event, "providers")} onClick={() => changeTab("providers")}>
          Provider connections
        </button>
      </div>

      <div id="tokens-panel" role="tabpanel" aria-labelledby="tokens-tab" hidden={tab !== "tokens"} tabIndex={0} className={styles.tabPanel}>
        {tab === "tokens" && (
          <>
            {notice && <div role="status" className={notice.kind === "error" ? styles.noticeError : styles.notice}>{notice.text}</div>}
            {!loading && !loadError && accessRemoved > 0 && <div className={styles.accessAlert} role="status"><Icon name="lock" size={17} /><span><strong>{accessRemoved} token{accessRemoved === 1 ? "" : "s"} cannot authenticate</strong> because the creator no longer has administrator access. Revoke unused credentials.</span></div>}
            {loading ? (
              <section className={styles.statePanel} role="status"><div className={styles.spinner} aria-hidden="true" /><h2>Loading workspace tokens</h2><p>Checking access and current token status.</p></section>
            ) : loadError ? (
              <section className={styles.statePanel} role="alert">
                <span className={styles.stateIcon}><Icon name="lock" size={22} /></span>
                <h2>{loadError.status === 403 ? "Access restricted" : loadError.status === 401 ? "Sign in required" : "Tokens unavailable"}</h2>
                <p>{loadError.message}</p>
                {loadError.status === 401 ? <Link className={styles.secondary} href="/login">Sign in</Link> :
                  loadError.status !== 403 ? <button className={styles.secondary} type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button> : null}
              </section>
            ) : (
              <>
                <section className={styles.summary} aria-label="Token summary">
                  <div><span className={styles.summaryIcon}><Icon name="key" size={19} /></span><strong>{active}</strong><span>Active tokens</span></div>
                  <div><span className={styles.summaryIcon + " " + styles.summaryAmber}><Icon name="audit" size={19} /></span><strong>{expiring}</strong><span>Expiring within 7 days</span></div>
                  <div><span className={styles.summaryIcon + " " + styles.summaryMuted}><Icon name="lock" size={19} /></span><strong>{revoked}</strong><span>Revoked tokens</span></div>
                </section>

                <section className={styles.card} aria-labelledby="tokens-heading">
                  <div className={styles.cardHeader}>
                    <div><h2 id="tokens-heading">Workspace tokens</h2><p>Token secrets appear once when issued. Only a prefix is stored for display.</p></div>
                    <button type="button" className={styles.refresh} onClick={() => setRevision((value) => value + 1)} aria-label="Refresh tokens"><Icon name="audit" size={16} /> Refresh</button>
                  </div>
                  <div className={styles.toolbar}>
                    <label className={styles.search}>
                      <span className="visuallyHidden">Search tokens by name, prefix or creator</span>
                      <Icon name="key" size={16} />
                      <input type="search" placeholder="Search tokens" value={search} onChange={(event) => setSearch(event.target.value)} />
                    </label>
                    <label className={styles.filterLabel}>
                      <span className="visuallyHidden">Filter token status</span>
                      <select value={filter} onChange={(event) => setFilter(event.target.value as TokenFilter)}>
                        <option value="all">All statuses</option>
                        <option value="active">Active</option>
                        <option value="expired">Expired</option>
                        <option value="creator_removed">Creator access removed</option>
                        <option value="revoked">Revoked</option>
                      </select>
                    </label>
                  </div>
                  {visible.length ? (
                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead><tr><th scope="col">Token</th><th scope="col">Scope</th><th scope="col">Created</th><th scope="col">Expires</th><th scope="col">Last used</th><th scope="col">Status</th><th scope="col"><span className="visuallyHidden">Actions</span></th></tr></thead>
                        <tbody>{visible.map((token) => {
                          const status = statusFor(token);
                          return <tr key={token.id}>
                            <td data-label="Token"><strong>{token.name}</strong><code>{token.prefix}…</code>{token.rotatedFromId && <small className={styles.replacement}>Replacement token</small>}</td>
                            <td data-label="Scope"><span className={styles.scope}>{token.scope}</span></td>
                            <td data-label="Created"><time dateTime={token.createdAt}>{formatDate(token.createdAt)}</time><small>by {token.createdByName}</small></td>
                            <td data-label="Expires"><time dateTime={token.expiresAt}>{formatDate(token.expiresAt)}</time></td>
                            <td data-label="Last used">{token.lastUsedAt ? <time dateTime={token.lastUsedAt}>{formatDate(token.lastUsedAt)}</time> : <span className={styles.muted}>Never used</span>}</td>
                            <td data-label="Status"><span className={styles.status} data-status={status}>{statusLabels[status]}</span></td>
                            <td data-label="Actions">{canManage && status !== "revoked" ? <div className={styles.actions}>
                              {(status === "active" || status === "expiring" || status === "creator_removed") && <button type="button" onClick={() => openRotate(token)} aria-label={(status === "creator_removed" ? "Replace " : "Rotate ") + token.name}>{status === "creator_removed" ? "Replace" : "Rotate"}</button>}
                              <button type="button" className={styles.dangerText} onClick={() => openRevoke(token)} aria-label={"Revoke " + token.name}>Revoke</button>
                            </div> : <span className={styles.muted}>—</span>}</td>
                          </tr>;
                        })}</tbody>
                      </table>
                    </div>
                  ) : (
                    <div className={styles.empty}>
                      <span className={styles.stateIcon}><Icon name="key" size={22} /></span>
                      <h3>{tokens.length ? "No matching tokens" : "No workspace tokens yet"}</h3>
                      <p>{tokens.length ? "Change the search or status filter." : "Create a scoped token to connect your analytics integration."}</p>
                      {tokens.length ? <button type="button" className={styles.secondary} onClick={() => { setSearch(""); setFilter("all"); }}>Clear filters</button>
                        : canManage ? <button type="button" className={styles.secondary} onClick={openCreate}>Create token</button> : null}
                    </div>
                  )}
                </section>

                <section className={styles.example} aria-labelledby="example-heading">
                  <div><span className={styles.exampleIcon}><Icon name="analytics" size={18} /></span><div><h2 id="example-heading">Analytics API</h2><p>Read aggregated workspace analytics with the <code>analytics:read</code> scope.</p></div></div>
                  <div className={styles.exampleCode}><pre><code>{requestExample}</code></pre><button type="button" onClick={() => void copyExample()}>Copy request</button></div>
                  <p className={styles.exampleNote}>Use a token created here as the Bearer value. The API returns aggregate metrics for 7, 30, or 90 days.</p>
                </section>
                <p className={styles.auditLink}>Token changes are recorded in <Link href="/settings/activity">Workspace Activity <Icon name="arrow" size={13} /></Link>.</p>
              </>
            )}
          </>
        )}
      </div>
      <div id="providers-panel" role="tabpanel" aria-labelledby="providers-tab" hidden={tab !== "providers"} tabIndex={0} className={styles.tabPanel}>
        {tab === "providers" && <ProviderConnections embedded />}
      </div>

      <dialog ref={createDialog} className={styles.dialog} aria-labelledby="create-title" onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => setActionError("")}>
        <form onSubmit={(event) => void createToken(event)}>
          <div className={styles.dialogIcon}><Icon name="key" size={20} /></div>
          <h2 id="create-title">Create workspace token</h2>
          <p>Give this integration a clear name. The token can read aggregate analytics only.</p>
          <label className={styles.field}>Token name
            <input autoComplete="off" required minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} placeholder="Reporting integration" />
          </label>
          <label className={styles.field}>Expires after
            <select value={createDays} onChange={(event) => setCreateDays(Number(event.target.value) as ExpiryDays)}>
              <option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option>
            </select>
          </label>
          <div className={styles.fixedScope}><span>Scope</span><code>analytics:read</code></div>
          {actionError && <p className={styles.formError} role="alert">{actionError}</p>}
          <div className={styles.dialogActions}><button type="button" className={styles.secondary} disabled={busy} onClick={() => createDialog.current?.close()}>Cancel</button><button type="submit" className={styles.primary} disabled={busy}>{busy ? "Creating…" : "Create token"}</button></div>
        </form>
      </dialog>

      <dialog ref={rotateDialog} className={styles.dialog} aria-labelledby="rotate-title" onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => { setRotationTarget(null); setActionError(""); }}>
        <div className={styles.dialogIcon}><Icon name="key" size={20} /></div>
        <h2 id="rotate-title">Rotate token</h2>
        <p>A replacement for <strong>{rotationTarget?.name}</strong> will be issued under your account. {rotationTarget && !rotationTarget.creatorHasAccess ? "The original token cannot authenticate because its creator lost access; revoke it after updating your integration." : "The existing token stays active until you revoke it, giving your integration time to switch."}</p>
        <label className={styles.field}>Replacement expires after
          <select value={rotateDays} onChange={(event) => setRotateDays(Number(event.target.value) as ExpiryDays)}>
            <option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>365 days</option>
          </select>
        </label>
        {actionError && <p className={styles.formError} role="alert">{actionError}</p>}
        <div className={styles.dialogActions}><button type="button" className={styles.secondary} disabled={busy} onClick={() => rotateDialog.current?.close()}>Cancel</button><button type="button" className={styles.primary} disabled={busy} onClick={() => void rotateToken()}>{busy ? "Rotating…" : "Create replacement"}</button></div>
      </dialog>

      <dialog ref={revokeDialog} className={styles.dialog} aria-labelledby="revoke-title" onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={() => { setRevokeTarget(null); setActionError(""); }}>
        <div className={styles.dialogIcon + " " + styles.dialogDanger}><Icon name="lock" size={20} /></div>
        <h2 id="revoke-title">Revoke token?</h2>
        <p><strong>{revokeTarget?.name}</strong> will stop working immediately. Update the integration first if it still uses this token.</p>
        {actionError && <p className={styles.formError} role="alert">{actionError}</p>}
        <div className={styles.dialogActions}><button type="button" className={styles.secondary} disabled={busy} onClick={() => revokeDialog.current?.close()}>Cancel</button><button type="button" className={styles.dangerButton} disabled={busy} onClick={() => void revokeToken()}>{busy ? "Revoking…" : "Revoke token"}</button></div>
      </dialog>

      <dialog ref={secretDialog} className={styles.dialog} aria-labelledby="secret-title" onClose={() => { setSecret(null); setCopied(false); setActionError(""); }}>
        <div className={styles.dialogIcon}><Icon name="shield" size={20} /></div>
        <h2 id="secret-title">{secret?.rotated ? "Replacement token ready" : "Token ready"}</h2>
        <p>Copy <strong>{secret?.name}</strong> now. This full secret is shown once and cannot be retrieved after closing this window.</p>
        <label className={styles.field}>Workspace token
          <input className={styles.secretInput} readOnly aria-label="New workspace token, shown once" value={secret?.value ?? ""} onFocus={(event) => event.currentTarget.select()} />
        </label>
        {actionError && <p className={styles.formError} role="alert">{actionError}</p>}
        <div className={styles.dialogActions}><button type="button" className={styles.secondary} onClick={() => secretDialog.current?.close()}>Done</button><button type="button" className={styles.primary} onClick={() => void copySecret()}>{copied ? "Copied" : "Copy token"}</button></div>
      </dialog>
    </div>
  );
}
