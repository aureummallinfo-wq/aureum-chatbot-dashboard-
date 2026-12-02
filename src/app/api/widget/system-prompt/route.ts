import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT widget_system_prompt FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
    [session.workspaceId],
  )) as Array<{ widget_system_prompt: string }>;

  if (!rows[0]) {
    return NextResponse.json({ error: "Workspace not found." }, { status: 404 });
  }

  return NextResponse.json({ systemPrompt: rows[0].widget_system_prompt });
}

export async function PUT(request: Request) {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: { systemPrompt?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (typeof body.systemPrompt !== "string") {
    return NextResponse.json({ error: "systemPrompt must be a string." }, { status: 400 });
  }

  const prompt = body.systemPrompt.trim().slice(0, 4000);

  await ensureWidgetTablesOnce();
  const db = getSqlExecutor();
  await db.query(
    "UPDATE chatbot_workspaces SET widget_system_prompt = $1 WHERE id = $2",
    [prompt, session.workspaceId],
  );

  return NextResponse.json({ updated: true });
}
