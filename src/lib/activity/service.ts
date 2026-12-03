import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";
import type { ActivityEvent, ActivityList } from "./contracts";
import { encodeActivityCursor, type ActivityFilters } from "./input";

type ActivityRow = {
  events: ActivityEvent[];
  actors: Array<{ id: string; name: string }>;
};

/**
 * Reads one statement/snapshot. The access CTE is inside the activity query so
 * a role change between session validation and this read cannot expose history.
 * Returning no row means this user is not currently an owner or admin.
 */
export async function listWorkspaceActivity(
  workspaceId: string,
  userId: string,
  filters: ActivityFilters,
): Promise<ActivityList | null> {
  const params: unknown[] = [workspaceId, userId];
  const conditions = ["activity.workspace_id = $1", "EXISTS (SELECT 1 FROM access)"];
  const add = (value: unknown, cast: string) => {
    params.push(value);
    return "$" + params.length + cast;
  };
  if (filters.action) conditions.push("activity.action = " + add(filters.action, "::text"));
  if (filters.actor) conditions.push("activity.actor_user_id = " + add(filters.actor, "::uuid"));
  if (filters.resource) conditions.push("activity.resource_type = " + add(filters.resource, "::text"));
  if (filters.from) conditions.push("activity.occurred_at >= " + add(filters.from, "::timestamptz"));
  if (filters.to) conditions.push("activity.occurred_at < " + add(filters.to, "::timestamptz"));
  if (filters.cursor) {
    const at = add(filters.cursor.occurredAt, "::timestamptz");
    const id = add(filters.cursor.id, "::uuid");
    conditions.push("(activity.occurred_at, activity.id) < (" + at + ", " + id + ")");
  }
  const pageLimit = add(filters.limit + 1, "::integer");
  const sql = `WITH access AS MATERIALIZED (
    SELECT 1 FROM chatbot_workspace_members
    WHERE workspace_id = $1 AND user_id = $2 AND role IN ('owner', 'admin')
  ), page AS (
    SELECT activity.id, activity.action, activity.resource_type,
      activity.resource_id, activity.actor_user_id, actor.name AS actor_name,
      activity.details, activity.occurred_at
    FROM chatbot_workspace_activity AS activity
    JOIN chatbot_users AS actor ON actor.id = activity.actor_user_id
    WHERE ${conditions.join(" AND ")}
    ORDER BY activity.occurred_at DESC, activity.id DESC
    LIMIT ${pageLimit}
  ), actor_options AS (
    SELECT DISTINCT activity.actor_user_id AS id, actor.name
    FROM chatbot_workspace_activity AS activity
    JOIN chatbot_users AS actor ON actor.id = activity.actor_user_id
    WHERE activity.workspace_id = $1 AND EXISTS (SELECT 1 FROM access)
    ORDER BY actor.name ASC, activity.actor_user_id ASC
    LIMIT 200
  )
  SELECT
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'action', p.action, 'resourceType', p.resource_type,
        'resourceId', p.resource_id, 'actor', jsonb_build_object('id', p.actor_user_id, 'name', p.actor_name),
        'details', p.details, 'occurredAt', p.occurred_at
      ) ORDER BY p.occurred_at DESC, p.id DESC) FROM page AS p
    ), '[]'::jsonb) AS events,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) ORDER BY a.name, a.id)
      FROM actor_options AS a
    ), '[]'::jsonb) AS actors
  FROM access`;
  const rows = await getSqlExecutor().query(sql, params) as ActivityRow[];
  const row = rows[0];
  if (!row) return null;
  const hasMore = row.events.length > filters.limit;
  const events = row.events.slice(0, filters.limit);
  const last = events.at(-1);
  return {
    events,
    nextCursor: hasMore && last ? encodeActivityCursor(last.occurredAt, last.id) : null,
    filters: { actors: row.actors },
  };
}
