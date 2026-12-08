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
const WidgetOriginSchema = z.string().trim().transform((value, context) => {
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    if ((!localHttp && url.protocol !== "https:") || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
      context.addIssue({ code: "custom", message: "Enter an HTTPS origin without a path." });
      return z.NEVER;
    }
    return url.origin;
  } catch {
    context.addIssue({ code: "custom", message: "Enter a valid website origin." });
    return z.NEVER;
  }
});
const AllowedOriginsSchema = z.array(WidgetOriginSchema).max(20)
  .transform((origins) => [...new Set(origins)]);
const SettingsSchema = z.object({
  botName: z.string().trim().min(1).max(100),
  welcomeMessage: z.string().trim().max(500),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toLowerCase()),
  avatarUrl: AvatarUrlSchema,
  allowedOrigins: AllowedOriginsSchema,
}).partial().strict().refine((value) => Object.keys(value).length > 0);

type SettingsRow = {
  widget_bot_name: string;
  widget_welcome_message: string;
  widget_primary_color: string;
  widget_avatar_url: string | null;
  widget_allowed_origins: string[];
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
    allowedOrigins: row.widget_allowed_origins,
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
      "SELECT widget_bot_name, widget_welcome_message, widget_primary_color, widget_avatar_url, widget_allowed_origins FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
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
  const values: unknown[] = [];
  if (input.botName !== undefined) {
    values.push(input.botName);
    updates.push("widget_bot_name = $" + values.length);
  }
  if (input.welcomeMessage !== undefined) {
    values.push(input.welcomeMessage);
    updates.push("widget_welcome_message = $" + values.length);
  }
  if (input.primaryColor !== undefined) {
    values.push(input.primaryColor);
    updates.push("widget_primary_color = $" + values.length);
  }
  if (input.avatarUrl !== undefined) {
    values.push(input.avatarUrl);
    updates.push("widget_avatar_url = $" + values.length);
  }
  if (input.allowedOrigins !== undefined) {
    values.push(input.allowedOrigins);
    updates.push("widget_allowed_origins = $" + values.length + "::text[]");
  }

  try {
    await ensureWidgetTablesOnce();
    values.push(session.workspaceId);
    const rows = await getSqlExecutor().query(
      "UPDATE chatbot_workspaces SET " + updates.join(", ") + " WHERE id = $" + values.length +
        " RETURNING widget_bot_name, widget_welcome_message, widget_primary_color, widget_avatar_url, widget_allowed_origins",
      values,
    ) as SettingsRow[];
    if (!rows[0]) return json({ error: "Workspace not found." }, 404);
    return json({ updated: true, settings: publicSettings(rows[0]) });
  } catch (cause) {
    console.error("widget_settings_save_failed", { error: cause instanceof Error ? cause.name : "unknown" });
    return json({ error: "Widget settings could not be saved." }, 503);
  }
}


