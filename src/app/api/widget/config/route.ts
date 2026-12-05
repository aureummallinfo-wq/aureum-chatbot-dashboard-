import { getWorkspaceByPublicKey, ensureWidgetTablesOnce } from "@/lib/widget/db";
import { corsJsonResponse, corsOptionsResponse } from "@/lib/widget/cors";
import { CONSENT_VERSION } from "@/lib/platform/contract";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsOptionsResponse();
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const key = url.searchParams.get("key");

  if (!key) {
    return corsJsonResponse(
      { error: { code: "missing_key", message: "The 'key' query parameter is required." } },
      { status: 400 },
    );
  }

  try {
    await ensureWidgetTablesOnce();
    const workspace = await getWorkspaceByPublicKey(key);
    if (!workspace) {
      return corsJsonResponse(
        { error: { code: "invalid_key", message: "No workspace found for this key." } },
        { status: 404 },
      );
    }

    return corsJsonResponse(
      {
        botName: workspace.widget_bot_name,
        welcomeMessage: workspace.widget_welcome_message,
        primaryColor: workspace.widget_primary_color,
        avatarUrl: workspace.widget_avatar_url,
        consentVersion: CONSENT_VERSION,
        privacyUrl: configuredPrivacyUrl(),
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
        },
      },
    );
  } catch {
    return corsJsonResponse(
      { error: { code: "internal_error", message: "Failed to load widget configuration." } },
      { status: 500 },
    );
  }
}

function configuredPrivacyUrl(environment: NodeJS.ProcessEnv = process.env) {
  const value = environment.CHATBOT_PRIVACY_URL?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

