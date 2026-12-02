import { getSession } from "@/lib/auth/session";
import { getSettingsSnapshot } from "@/lib/settings/service";
import { settingsJson } from "@/lib/settings/http";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET() {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) {
    return settingsJson({ error: "Not authenticated." }, 401);
  }

  try {
    const snapshot = await getSettingsSnapshot(session.workspaceId, session.userId);
    if (!snapshot) return settingsJson({ error: "Workspace access is required." }, 403);
    return settingsJson(snapshot);
  } catch (cause) {
    console.error("dashboard_settings_unavailable", {
      error: cause instanceof Error ? cause.name : "unknown",
    });
    return settingsJson({ error: "Settings are temporarily unavailable." }, 503);
  }
}
