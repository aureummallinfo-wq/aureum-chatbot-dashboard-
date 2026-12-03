import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

const AvatarUrlSchema = z.union([
  z.null(),
  z.string().trim().max(2048).refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }),
]);
const SettingsSchema = z.object({
  botName: z.string().trim().min(1).max(100),
  welcomeMessage: z.string().trim().max(500),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toLowerCase()),
  avatarUrl: AvatarUrlSchema,
}).partial().strict().refine((value) => Object.keys(value).length > 0);

type SettingsRow = {
  widget_bot_name: string;
  widget_welcome_message: string;
  widget_primary_color: string;
  widget_avatar_url: string | null;
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || request.headers.get("sec-fetch-site") === "cross-site") return false;
  try {
    const url = new URL(origin);
    return url.origin === new URL(request.url).origin && url.host === host;
  } catch {
    return false;
  }
}

async function membership(userId: string, workspaceId: string) {
  const rows = await getSqlExecutor().query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2 LIMIT 1",
    [userId, workspaceId],
  );
  return (rows[0] as { role?: unknown } | undefined)?.role;
}

function publicSettings(row: SettingsRow) {
  return {
    botName: row.widget_bot_name,
    welcomeMessage: row.widget_welcome_message,
    primaryColor: row.widget_primary_color,
    avatarUrl: row.widget_avatar_url,
  };
}

export async function GET() {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return json({ error: "Not authenticated." }, 401);

  try {
    const role = await membership(session.userId, session.workspaceId);
    if (!role) return json({ error: "Workspace access is required." }, 403);
    await ensureWidgetTablesOnce();
    const rows = await getSqlExecutor().query(
      "SELECT widget_bot_name, widget_welcome_message, widget_primary_color, widget_avatar_url FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
      [session.workspaceId],
    ) as SettingsRow[];
    if (!rows[0]) return json({ error: "Workspace not found." }, 404);
    return json({ ...publicSettings(rows[0]), canEdit: role === "owner" || role === "admin" });
  } catch (cause) {
    console.error("widget_settings_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return json({ error: "Widget settings are temporarily unavailable." }, 503);
  }
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return json({ error: "Not authenticated." }, 401);
  if (!sameOrigin(request)) return json({ error: "The request must come from this dashboard." }, 403);

  try {
    const role = await membership(session.userId, session.workspaceId);
    if (role !== "owner" && role !== "admin") {
      return json({ error: "Workspace admin access is required." }, 403);
    }
  } catch (cause) {
    console.error("widget_settings_access_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return json({ error: "Widget settings are temporarily unavailable." }, 503);
  }

  let input: z.infer<typeof SettingsSchema>;
  try {
    input = SettingsSchema.parse(await readJsonRequest(request, { maxBytes: 4096 }));
  } catch (cause) {
    if (cause instanceof HttpRequestGuardError) return json({ error: cause.message }, cause.status);
    if (cause instanceof ZodError || cause instanceof SyntaxError) {
      return json({ error: "Enter valid widget settings." }, 400);
    }
    return json({ error: "Invalid widget settings." }, 400);
  }

  const updates: string[] = [];
  const changes: string[] = [];
  const values: unknown[] = [];
  if (input.botName !== undefined) {
    values.push(input.botName);
    updates.push("widget_bot_name = $" + values.length);
    changes.push("widget_bot_name IS DISTINCT FROM $" + values.length);
  }
  if (input.welcomeMessage !== undefined) {
    values.push(input.welcomeMessage);
    updates.push("widget_welcome_message = $" + values.length);
    changes.push("widget_welcome_message IS DISTINCT FROM $" + values.length);
  }
  if (input.primaryColor !== undefined) {
    values.push(input.primaryColor);
    updates.push("widget_primary_color = $" + values.length);
    changes.push("widget_primary_color IS DISTINCT FROM $" + values.length);
  }
  if (input.avatarUrl !== undefined) {
    values.push(input.avatarUrl);
    updates.push("widget_avatar_url = $" + values.length);
    changes.push("widget_avatar_url IS DISTINCT FROM $" + values.length);
  }

  try {
    await ensureWidgetTablesOnce();
    values.push(session.workspaceId);
    const workspaceParam = values.length;
    values.push(session.userId);
    const actorParam = values.length;
    // Only validated field names are included. No setting value enters activity details.
    values.push(JSON.stringify({ submittedFields: Object.keys(input) }));
    const detailsParam = values.length;
    const rows = await getSqlExecutor().query(
      [
        "WITH changed AS (",
        "UPDATE chatbot_workspaces SET " + updates.join(", "),
        "WHERE id = $" + workspaceParam,
        "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = $" + workspaceParam,
        " AND actor.user_id = $" + actorParam + " AND actor.role IN ('owner', 'admin'))",
        "AND (" + changes.join(" OR ") + ")",
        "RETURNING id, widget_bot_name, widget_welcome_message, widget_primary_color, widget_avatar_url",
        "), logged AS (",
        "INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)",
        "SELECT $" + workspaceParam + ", $" + actorParam + ", 'widget.settings.updated', 'widget', changed.id,",
        " $" + detailsParam + "::jsonb FROM changed RETURNING id",
        ")",
        "SELECT changed.widget_bot_name, changed.widget_welcome_message,",
        " changed.widget_primary_color, changed.widget_avatar_url FROM changed JOIN logged ON true",
        "UNION ALL",
        "SELECT w.widget_bot_name, w.widget_welcome_message, w.widget_primary_color, w.widget_avatar_url",
        "FROM chatbot_workspaces w WHERE w.id = $" + workspaceParam,
        "AND EXISTS (SELECT 1 FROM chatbot_workspace_members actor WHERE actor.workspace_id = w.id",
        " AND actor.user_id = $" + actorParam + " AND actor.role IN ('owner', 'admin'))",
        "AND NOT EXISTS (SELECT 1 FROM changed)",
      ].join("\n"),
      values,
    ) as SettingsRow[];
    if (!rows[0]) return json({ error: "Workspace not found." }, 404);
    return json({ updated: true, settings: publicSettings(rows[0]) });
  } catch (cause) {
    console.error("widget_settings_save_failed", { error: cause instanceof Error ? cause.name : "unknown" });
    return json({ error: "Widget settings could not be saved." }, 503);
  }
}
