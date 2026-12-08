import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce, ensureWorkspacePublicKey } from "@/lib/widget/db";
import { widgetScriptUrl } from "@/lib/widget/deployment";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) return json({ error: "Not authenticated." }, 401);

  try {
    const rows = await getSqlExecutor().query(
      "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2 LIMIT 1",
      [session.userId, session.workspaceId],
    );
    if (!rows[0]) return json({ error: "Workspace access is required." }, 403);
    await ensureWidgetTablesOnce();
    const publicKey = await ensureWorkspacePublicKey(session.workspaceId);
    if (!publicKey) return json({ error: "Workspace not found." }, 404);
    return json({ publicKey, scriptUrl: widgetScriptUrl(publicKey) });
  } catch (cause) {
    console.error("widget_embed_key_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return json({ error: "Widget embed configuration is temporarily unavailable." }, 503);
  }
}


