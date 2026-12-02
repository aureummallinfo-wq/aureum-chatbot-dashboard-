import { getSession } from "@/lib/auth/session";
import { readSettingsName, settingsJson, settingsRequestError } from "@/lib/settings/http";
import { updateWorkspaceName } from "@/lib/settings/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session?.userId || !session.workspaceId) {
    return settingsJson({ error: "Not authenticated." }, 401);
  }

  let name: string;
  try {
    name = await readSettingsName(request);
  } catch (cause) {
    const response = settingsRequestError(cause);
    if (response) return response;
    console.error("dashboard_workspace_settings_request_failed", {
      error: cause instanceof Error ? cause.name : "unknown",
    });
    return settingsJson({ error: "Settings are temporarily unavailable." }, 503);
  }

  try {
    const workspace = await updateWorkspaceName(session.workspaceId, session.userId, name);
    if (!workspace) return settingsJson({ error: "Workspace admin access is required." }, 403);
    return settingsJson({ workspace });
  } catch (cause) {
    console.error("dashboard_workspace_settings_unavailable", {
      error: cause instanceof Error ? cause.name : "unknown",
    });
    return settingsJson({ error: "Settings are temporarily unavailable." }, 503);
  }
}
