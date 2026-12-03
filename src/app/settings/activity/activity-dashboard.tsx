"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import styles from "./activity.module.css";

type Actor = { id: string; name: string };
type ActivityEvent = {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  actor: Actor;
  details: Record<string, unknown>;
  occurredAt: string;
};
type ActivityResponse = {
  events: ActivityEvent[];
  nextCursor: string | null;
  filters: { actors: Actor[] };
};
type Range = "7d" | "30d" | "90d" | "all" | "custom";
type Filters = { action: string; actor: string; resource: string; range: Range; from: string; to: string };

const actions = [
  { value: "team.invitation.issued", label: "Invitation issued" },
  { value: "team.invitation.revoked", label: "Invitation revoked" },
  { value: "team.invitation.accepted", label: "Invitation accepted" },
  { value: "team.member.role_changed", label: "Member role changed" },
  { value: "team.member.removed", label: "Member removed" },
  { value: "workspace.renamed", label: "Workspace renamed" },
  { value: "widget.settings.updated", label: "Widget settings updated" },
  { value: "widget.prompt.updated", label: "Widget prompt updated" },
  { value: "profile.updated", label: "Profile updated" },
  { value: "knowledge.document.ready", label: "Document processed" },
  { value: "knowledge.document.submitted", label: "Document sent for review" },
  { value: "knowledge.document.published", label: "Document published" },
  { value: "knowledge.document.rejected", label: "Document rejected" },
  { value: "knowledge.document.withdrawn", label: "Document withdrawn" },
  { value: "knowledge.document.deleted", label: "Draft document deleted" },
  { value: "api_key.created", label: "Workspace token created" },
  { value: "api_key.rotated", label: "Workspace token rotated" },
  { value: "api_key.revoked", label: "Workspace token revoked" },
] as const;

const resources = [
  { value: "invitation", label: "Invitations" },
  { value: "member", label: "Members" },
  { value: "workspace", label: "Workspace" },
  { value: "widget", label: "Widget" },
  { value: "profile", label: "Profiles" },
  { value: "knowledge_document", label: "Knowledge documents" },
  { value: "workspace_token", label: "Workspace tokens" },
] as const;

const initialFilters: Filters = { action: "", actor: "", resource: "", range: "all", from: "", to: "" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isActor(value: unknown): value is Actor {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string";
}

function isActivityResponse(value: unknown): value is ActivityResponse {
  return isRecord(value) && Array.isArray(value.events) &&
    (typeof value.nextCursor === "string" || value.nextCursor === null) &&
    isRecord(value.filters) && Array.isArray(value.filters.actors) &&
    value.filters.actors.every(isActor) &&
    value.events.every((event: unknown) =>
      isRecord(event) && typeof event.id === "string" && typeof event.action === "string" &&
      typeof event.resourceType === "string" && (typeof event.resourceId === "string" || event.resourceId === null) &&
      isActor(event.actor) && isRecord(event.details) &&
      typeof event.occurredAt === "string" && !Number.isNaN(Date.parse(event.occurredAt)),
    );
}

function dateBounds(filters: Filters): { from?: string; to?: string } {
  if (filters.range === "custom") {
    const from = filters.from ? new Date(filters.from + "T00:00:00").toISOString() : undefined;
    const to = filters.to ? new Date(filters.to + "T00:00:00") : undefined;
    if (to) to.setDate(to.getDate() + 1);
    return { from, to: to?.toISOString() };
  }
  if (filters.range === "all") return {};
  const days = filters.range === "7d" ? 7 : filters.range === "90d" ? 90 : 30;
  const from = new Date();
  from.setDate(from.getDate() - days);
  return { from: from.toISOString() };
}

function shiftDate(date: string, days: number): string {
  const shifted = new Date(date + "T00:00:00Z");
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function queryFor(filters: Filters, cursor?: string): string {
  const params = new URLSearchParams({ limit: "30" });
  if (filters.action) params.set("action", filters.action);
  if (filters.actor) params.set("actor", filters.actor);
  if (filters.resource) params.set("resource", filters.resource);
  const bounds = dateBounds(filters);
  if (bounds.from) params.set("from", bounds.from);
  if (bounds.to) params.set("to", bounds.to);
  if (cursor) params.set("cursor", cursor);
  return "/api/dashboard/activity?" + params.toString();
}

async function fetchActivity(filters: Filters, signal: AbortSignal, cursor?: string): Promise<ActivityResponse> {
  const response = await fetch(queryFor(filters, cursor), { credentials: "same-origin", cache: "no-store", signal });
  if (response.status === 403) throw Object.assign(new Error("Only workspace owners and admins can view activity."), { status: 403 });
  if (response.status === 401) throw Object.assign(new Error("Your session has expired. Sign in again to continue."), { status: 401 });
  if (!response.ok) throw new Error("Activity could not be loaded. Please try again.");
  const body: unknown = await response.json();
  if (!isActivityResponse(body)) throw new Error("Activity could not be loaded. Please try again.");
  return body;
}

function actionLabel(action: string): string {
  return actions.find((item) => item.value === action)?.label ?? "Workspace activity";
}

function resourceLabel(resource: string): string {
  return resources.find((item) => item.value === resource)?.label.replace(/s$/, "") ?? "Workspace item";
}

function resourceDestination(resource: string): { href: string; label: string } | null {
  switch (resource) {
    case "invitation":
    case "member": return { href: "/settings/team", label: "Team" };
    case "workspace":
    case "profile": return { href: "/settings", label: "Settings" };
    case "widget": return { href: "/settings/widget", label: "Widget" };
    case "knowledge_document": return { href: "/studio/knowledge", label: "Knowledge" };
    case "workspace_token": return { href: "/settings/api-keys", label: "API access" };
    default: return null;
  }
}

function categoryFor(action: string): "team" | "workspace" | "widget" | "knowledge" | "profile" {
  if (action.startsWith("team.")) return "team";
  if (action.startsWith("widget.")) return "widget";
  if (action.startsWith("knowledge.")) return "knowledge";
  if (action.startsWith("profile.")) return "profile";
  return "workspace";
}

function eventDate(iso: string): Date {
  return new Date(iso);
}
function dateHeading(iso: string): string {
  const date = eventDate(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "Today";
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(date);
}
function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(eventDate(iso));
}
function fullDateLabel(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "short" }).format(eventDate(iso));
}
function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "A";
}
function safeFieldNames(details: Record<string, unknown>, key: "changedFields" | "submittedFields"): string[] {
  if (!Array.isArray(details[key])) return [];
  return details[key].filter((value: unknown): value is string =>
    typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_.]{0,59}$/.test(value),
  );
}
function roleName(value: unknown): string | null {
  return value === "owner" || value === "admin" || value === "member"
    ? value.charAt(0).toUpperCase() + value.slice(1) : null;
}

export function ActivityEventRow({ event, onOpen }: { event: ActivityEvent; onOpen: () => void }) {
  const category = categoryFor(event.action);
  const icon = category === "team" ? "users" : category === "knowledge" ? "knowledge" : category === "widget" ? "globe" : category === "profile" ? "settings" : "audit";
  return (
    <li>
      <button className={styles.eventButton} type="button" onClick={onOpen} aria-label={actionLabel(event.action) + " by " + event.actor.name + " at " + fullDateLabel(event.occurredAt) + ". View details"}>
        <span className={styles.eventIcon} data-category={category}><Icon name={icon} /></span>
        <span className={styles.eventBody}><strong>{actionLabel(event.action)}</strong><span><b>{event.actor.name}</b><span aria-hidden="true"> · </span>{resourceLabel(event.resourceType)}</span></span>
        <time dateTime={event.occurredAt}>{timeLabel(event.occurredAt)}</time>
        <span className={styles.eventChevron} aria-hidden="true">›</span>
      </button>
    </li>
  );
}

export function ActivityDashboard() {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [moreError, setMoreError] = useState("");
  const [denied, setDenied] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<ActivityEvent | null>(null);
  const moreAbort = useRef<AbortController | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const destinationRef = useRef<HTMLAnchorElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchActivity(filters, controller.signal).then(setData).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      setData(null);
      if (isRecord(reason) && reason.status === 403) setDenied(true);
      else setError(reason instanceof Error ? reason.message : "Activity could not be loaded.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, retry]);

  useEffect(() => {
    if (!selected) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelected(null);
        previousFocus.current?.focus();
      }
      if (event.key === "Tab") {
        const first = closeRef.current;
        const last = destinationRef.current ?? first;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected]);

  function prepareReload() {
    moreAbort.current?.abort();
    setLoading(true);
    setLoadingMore(false);
    setError("");
    setMoreError("");
    setDenied(false);
    setSelected(null);
  }
  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    prepareReload();
    setFilters((current) => ({ ...current, [key]: value }));
  }
  function resetFilters() {
    prepareReload();
    setFilters(initialFilters);
  }
  function refresh() {
    prepareReload();
    setRetry((value) => value + 1);
  }
  function closeDetail() {
    setSelected(null);
    previousFocus.current?.focus();
  }
  async function loadMore() {
    if (!data?.nextCursor || loadingMore) return;
    const controller = new AbortController();
    moreAbort.current?.abort();
    moreAbort.current = controller;
    setLoadingMore(true);
    setMoreError("");
    try {
      const next = await fetchActivity(filters, controller.signal, data.nextCursor);
      if (controller.signal.aborted) return;
      setData((current) => current ? {
        ...next,
        events: [...current.events, ...next.events.filter((event) => !current.events.some((existing) => existing.id === event.id))],
      } : next);
    } catch (reason: unknown) {
      if (!controller.signal.aborted) setMoreError(reason instanceof Error ? reason.message : "More activity could not be loaded.");
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false);
    }
  }

  const activeFilters = filters.action !== "" || filters.actor !== "" || filters.resource !== "" || filters.range !== "all";
  const groups: { day: string; events: ActivityEvent[] }[] = [];
  if (data) for (const event of data.events) {
    const day = eventDate(event.occurredAt).toDateString();
    const last = groups[groups.length - 1];
    if (last?.day === day) last.events.push(event);
    else groups.push({ day, events: [event] });
  }
  const fields = selected ? safeFieldNames(selected.details, "changedFields") : [];
  const submittedFields = selected ? safeFieldNames(selected.details, "submittedFields") : [];
  const fromRole = selected ? roleName(selected.details.fromRole) : null;
  const toRole = selected ? roleName(selected.details.toRole) : null;
  const destination = selected ? resourceDestination(selected.resourceType) : null;

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div>
          <PageEyebrow>WORKSPACE GOVERNANCE</PageEyebrow>
          <h1>Activity</h1>
          <p>Recorded changes across this workspace.</p>
        </div>
        <button className={styles.refreshButton} type="button" onClick={refresh} disabled={loading}>
          <Icon name="audit" /> Refresh
        </button>
      </header>

      <section className={styles.panel} aria-label="Workspace activity">
        <div className={styles.panelHeading}>
          <div className={styles.panelTitle}>
            <span className={styles.panelIcon}><Icon name="audit" /></span>
            <div><h2>Audit trail</h2><p>Team, workspace, widget and content changes</p></div>
          </div>
          {data && !loading && <span className={styles.loadedCount}>{data.events.length} loaded</span>}
        </div>

        <div className={styles.filters} aria-label="Activity filters">
          <label className={styles.filterField}><span>Action</span>
            <select value={filters.action} onChange={(event) => updateFilter("action", event.target.value)}>
              <option value="">All actions</option>
              {actions.map((action) => <option value={action.value} key={action.value}>{action.label}</option>)}
            </select>
          </label>
          <label className={styles.filterField}><span>Actor</span>
            <select value={filters.actor} onChange={(event) => updateFilter("actor", event.target.value)}>
              <option value="">All people</option>
              {data?.filters.actors.map((actor) => <option value={actor.id} key={actor.id}>{actor.name}</option>)}
            </select>
          </label>
          <label className={styles.filterField}><span>Resource</span>
            <select value={filters.resource} onChange={(event) => updateFilter("resource", event.target.value)}>
              <option value="">All resources</option>
              {resources.map((resource) => <option value={resource.value} key={resource.value}>{resource.label}</option>)}
            </select>
          </label>
          <label className={styles.filterField}><span>Date range</span>
            <select value={filters.range} onChange={(event) => updateFilter("range", event.target.value as Range)}>
              <option value="7d">Last 7 days</option><option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option><option value="all">All recorded</option>
              <option value="custom">Custom range</option>
            </select>
          </label>
          {activeFilters && <button className={styles.clearButton} type="button" onClick={resetFilters}>Clear filters</button>}
        </div>
        {filters.range === "custom" && <div className={styles.customRange}>
          <label className={styles.filterField}><span>From</span><input type="date" value={filters.from} min={filters.to ? shiftDate(filters.to, -364) : undefined} max={filters.to || undefined} onChange={(event) => updateFilter("from", event.target.value)} /></label>
          <label className={styles.filterField}><span>To</span><input type="date" value={filters.to} min={filters.from || undefined} max={filters.from ? shiftDate(filters.from, 364) : undefined} onChange={(event) => updateFilter("to", event.target.value)} /></label>
        </div>}

        <div className={styles.results} aria-busy={loading || loadingMore}>
          <div className={styles.resultHeader}><span>EVENTS</span><span>TIME</span></div>
          {loading && <div className={styles.skeleton} role="status" aria-label="Loading activity">
            {[0, 1, 2, 3].map((item) => <div className={styles.skeletonRow} key={item}><i /><div><span /><span /></div><b /></div>)}
          </div>}
          {!loading && denied && <div className={styles.state}>
            <span className={styles.stateIcon}><Icon name="lock" /></span>
            <h3>Activity is restricted</h3>
            <p>Only workspace owners and admins can view the audit trail.</p>
            <Link href="/settings">Back to settings</Link>
          </div>}
          {!loading && error && <div className={styles.state} role="alert">
            <span className={styles.stateIcon}><Icon name="audit" /></span>
            <h3>Unable to load activity</h3><p>{error}</p>
            <button type="button" onClick={refresh}>Try again</button>
          </div>}
          {!loading && data && data.events.length === 0 && <div className={styles.state}>
            <span className={styles.stateIcon}><Icon name="audit" /></span>
            <h3>{activeFilters ? "No matching activity" : "No activity recorded yet"}</h3>
            <p>{activeFilters ? "Adjust the filters to see other recorded events." : "Changes made from now on will appear here as they are recorded."}</p>
            {activeFilters && <button type="button" onClick={resetFilters}>Clear filters</button>}
          </div>}
          {!loading && data && groups.map((group) => <section className={styles.dayGroup} key={group.day}>
            <h3>{dateHeading(group.events[0].occurredAt)}</h3>
            <ol className={styles.eventList}>{group.events.map((event) => <ActivityEventRow key={event.id} event={event} onOpen={() => { previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setSelected(event); }} />)}</ol>
          </section>)}
          {!loading && data?.nextCursor && <div className={styles.pagination}>
            {moreError && <p role="alert">{moreError}</p>}
            <button type="button" disabled={loadingMore} onClick={loadMore}>{loadingMore ? "Loading…" : "Load more activity"}</button>
          </div>}
          {!loading && data && data.events.length > 0 && !data.nextCursor && <p className={styles.endMarker}>You’re up to date with the recorded history.</p>}
        </div>
      </section>
      <p className={styles.liveStatus} role="status" aria-live="polite">{loading ? "Loading activity" : denied ? "Activity access denied" : error ? "Activity failed to load" : data ? data.events.length + " events loaded" : ""}</p>

      {selected && <div className={styles.overlay} onMouseDown={(event) => { if (event.target === event.currentTarget) closeDetail(); }}>
        <aside className={styles.drawer} role="dialog" aria-modal="true" aria-labelledby="activity-detail-title">
          <div className={styles.drawerHeader}><div><PageEyebrow>EVENT DETAILS</PageEyebrow><h2 id="activity-detail-title">{actionLabel(selected.action)}</h2></div>
            <button ref={closeRef} type="button" className={styles.closeButton} onClick={closeDetail} aria-label="Close event details">×</button>
          </div>
          <div className={styles.drawerBody}>
            <div className={styles.drawerHighlight}><span className={styles.eventIcon} data-category={categoryFor(selected.action)}><Icon name="audit" /></span><div><strong>{actionLabel(selected.action)}</strong><time dateTime={selected.occurredAt}>{fullDateLabel(selected.occurredAt)}</time></div></div>
            <dl className={styles.detailList}>
              <div><dt>Actor</dt><dd><span className={styles.actorAvatar} aria-hidden="true">{initials(selected.actor.name)}</span>{selected.actor.name}</dd></div>
              <div><dt>Resource</dt><dd>{resourceLabel(selected.resourceType)}</dd></div>
              {selected.resourceId && <div><dt>Resource ID</dt><dd className={styles.monospace}>{selected.resourceId}</dd></div>}
              {toRole && <div><dt>{fromRole ? "Role change" : "Assigned role"}</dt><dd>{fromRole ? <>{fromRole} <span aria-hidden="true">→</span> {toRole}</> : toRole}</dd></div>}
              {fields.length > 0 && <div><dt>Fields changed</dt><dd className={styles.fieldList}>{fields.map((field) => <span key={field}>{field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ")}</span>)}</dd></div>}
              {submittedFields.length > 0 && <div><dt>Fields submitted</dt><dd className={styles.fieldList}>{submittedFields.map((field) => <span key={field}>{field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ")}</span>)}</dd></div>}
            </dl>
            {destination && <Link ref={destinationRef} className={styles.destinationLink} href={destination.href}>Open {destination.label}<Icon name="arrow" /></Link>}
            <div className={styles.recordReference}><span>Event ID</span><code>{selected.id}</code></div>
          </div>
        </aside>
      </div>}
    </div>
  );
}
