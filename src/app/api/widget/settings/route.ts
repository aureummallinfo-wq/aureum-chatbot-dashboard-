import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

type WidgetSettings = {
  bot_name: string;
  welcome_message: string;
  primary_color: string;
  avatar_url: string | null;
};

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();
  const rows = (await db.query(
    `SELECT widget_bot_name, widget_welcome_message, widget_primary_color, widget_avatar_url
     FROM chatbot_workspaces WHERE id = $1 LIMIT 1`,
    [session.workspaceId],
  )) as Array<{
    widget_bot_name: string;
    widget_welcome_message: string;
    widget_primary_color: string;
    widget_avatar_url: string | null;
  }>;

  if (!rows[0]) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  return NextResponse.json({
    botName: rows[0].widget_bot_name,
    welcomeMessage: rows[0].widget_welcome_message,
    primaryColor: rows[0].widget_primary_color,
    avatarUrl: rows[0].widget_avatar_url,
  });
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: Partial<{
    botName: string;
    welcomeMessage: string;
    primaryColor: string;
    avatarUrl: string | null;
  }>;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();

  const updates: string[] = [];
  const params: unknown[] = [];
  let paramIndex = 1;

  if (body.botName !== undefined) {
    const name = String(body.botName).trim().slice(0, 100);
    if (!name) return NextResponse.json({ error: "Bot name cannot be empty." }, { status: 400 });
    updates.push(`widget_bot_name = $${paramIndex++}`);
    params.push(name);
  }

  if (body.welcomeMessage !== undefined) {
    const msg = String(body.welcomeMessage).trim().slice(0, 500);
    updates.push(`widget_welcome_message = $${paramIndex++}`);
    params.push(msg);
  }

  if (body.primaryColor !== undefined) {
    const color = String(body.primaryColor).trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
      return NextResponse.json({ error: "Invalid color. Use hex format like #6366f1." }, { status: 400 });
    }
    updates.push(`widget_primary_color = $${paramIndex++}`);
    params.push(color);
  }

  if (body.avatarUrl !== undefined) {
    updates.push(`widget_avatar_url = $${paramIndex++}`);
    params.push(body.avatarUrl);
  }

  if (updates.length === 0) {
    return NextResponse.json({ error: "No fields to update." }, { status: 400 });
  }

  params.push(session.workspaceId);
  await db.query(
    `UPDATE chatbot_workspaces SET ${updates.join(", ")} WHERE id = $${paramIndex}`,
    params,
  );

  return NextResponse.json({ updated: true });
}
