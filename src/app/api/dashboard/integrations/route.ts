import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { getIntegrationStatus } from "@/lib/integrations/status";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET() {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) {
    return json({ error: "Not authenticated." }, 401);
  }

  try {
    const rows = await getSqlExecutor().query(
      "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2 LIMIT 1",
      [session.userId, session.workspaceId],
    );
    const role = (rows[0] as { role?: unknown } | undefined)?.role;
    if (role !== "owner" && role !== "admin") {
      return json({ error: "Workspace admin access is required." }, 403);
    }
    return json(await getIntegrationStatus());
  } catch (cause) {
    console.error("dashboard_integrations_unavailable", {
      error: cause instanceof Error ? cause.name : "unknown",
    });
    return json({ error: "Integration status is temporarily unavailable." }, 503);
  }
}
