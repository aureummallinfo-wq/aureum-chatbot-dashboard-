import { activityActions, activityResources, type ActivityAction, type ActivityResource } from "./contracts";

export class ActivityInputError extends Error {}
export type ActivityFilters = {
  limit: number;
  cursor?: { occurredAt: string; id: string };
  action?: ActivityAction;
  actor?: string;
  resource?: ActivityResource;
  from?: string;
  to?: string;
};

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const cursorTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/;
const isoTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const allowed = new Set(["limit", "cursor", "action", "actor", "resource", "from", "to"]);

function dateBoundary(value: string, endOfDay: boolean): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new ActivityInputError("Use a valid calendar date.");
    }
    if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString();
  }
  if (!isoTimestamp.test(value)) throw new ActivityInputError("Use an ISO timestamp or calendar date.");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new ActivityInputError("Use a valid timestamp.");
  return date.toISOString();
}

export function encodeActivityCursor(occurredAt: string, id: string): string {
  return Buffer.from(JSON.stringify([occurredAt, id]), "utf8").toString("base64url");
}

function decodeCursor(value: string) {
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ActivityInputError("Invalid activity cursor.");
  }
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) throw new Error("Noncanonical cursor");
    const data: unknown = JSON.parse(bytes.toString("utf8"));
    if (!Array.isArray(data) || data.length !== 2 ||
        typeof data[0] !== "string" || !cursorTimestamp.test(data[0]) ||
        !Number.isFinite(Date.parse(data[0])) || typeof data[1] !== "string" || !uuid.test(data[1])) {
      throw new Error("Invalid cursor data");
    }
    return { occurredAt: data[0], id: data[1] };
  } catch {
    throw new ActivityInputError("Invalid activity cursor.");
  }
}

export function parseActivityFilters(params: URLSearchParams): ActivityFilters {
  for (const [key] of params) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) {
      throw new ActivityInputError("Unsupported or repeated activity filter.");
    }
  }
  const filters: ActivityFilters = { limit: 30 };
  const limit = params.get("limit");
  if (limit !== null) {
    if (!/^[1-9]\d?$/.test(limit) || Number(limit) > 50) {
      throw new ActivityInputError("Page size must be from 1 to 50.");
    }
    filters.limit = Number(limit);
  }
  const cursor = params.get("cursor");
  if (cursor !== null) filters.cursor = decodeCursor(cursor);
  const action = params.get("action");
  if (action !== null) {
    if (!activityActions.includes(action as ActivityAction)) throw new ActivityInputError("Invalid action filter.");
    filters.action = action as ActivityAction;
  }
  const actor = params.get("actor");
  if (actor !== null) {
    if (!uuid.test(actor)) throw new ActivityInputError("Invalid actor filter.");
    filters.actor = actor;
  }
  const resource = params.get("resource");
  if (resource !== null) {
    if (!activityResources.includes(resource as ActivityResource)) throw new ActivityInputError("Invalid resource filter.");
    filters.resource = resource as ActivityResource;
  }
  const from = params.get("from");
  const to = params.get("to");
  if (from !== null) filters.from = dateBoundary(from, false);
  if (to !== null) filters.to = dateBoundary(to, true);
  if (filters.from && filters.to) {
    const span = Date.parse(filters.to) - Date.parse(filters.from);
    if (span <= 0 || span > 366 * 86400000) {
      throw new ActivityInputError("Choose a date range of up to one year.");
    }
  }
  return filters;
}
