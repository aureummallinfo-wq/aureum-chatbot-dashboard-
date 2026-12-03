import { NextResponse } from "next/server";
import { createWidgetAnalyticsService } from "@/lib/analytics/widget-service";
import { getWidgetAnalyticsStore } from "@/lib/analytics/widget-store";
import type { WidgetAnalyticsWindowDays } from "@/lib/analytics/widget-contracts";
import { validateWorkspaceApiToken } from "@/lib/workspace-tokens/service";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

const NO_STORE = { "Cache-Control": "no-store", Vary: "Authorization" };

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get("Authorization");
  // Only the Authorization header is a credential. Reject combined or malformed values.
  const match = authorization?.match(/^[Bb][Ee][Aa][Rr][Ee][Rr] (aur_live_[A-Za-z0-9_-]{43})$/);
  return match?.[1] ?? null;
}

function parseWindow(request: Request): WidgetAnalyticsWindowDays | null {
  const values = new URL(request.url).searchParams.getAll("windowDays");
  if (values.length === 0) return 30;
  if (values.length !== 1) return null;
  if (values[0] === "7") return 7;
  if (values[0] === "30") return 30;
  if (values[0] === "90") return 90;
  return null;
}

export async function GET(request: Request) {
  const token = bearerToken(request);
  if (!token) {
    return json({ error: "Invalid or missing bearer token." }, 401, {
      "WWW-Authenticate": 'Bearer realm="workspace-analytics"',
    });
  }

  try {
    const authorization = await validateWorkspaceApiToken(token, "analytics:read");
    if (!authorization) {
      return json({ error: "Invalid or missing bearer token." }, 401, {
        "WWW-Authenticate": 'Bearer realm="workspace-analytics"',
      });
    }

    const windowDays = parseWindow(request);
    if (windowDays === null) {
      return json({ error: "Choose a 7, 30, or 90 day window." }, 400);
    }

    const data = await createWidgetAnalyticsService({ store: getWidgetAnalyticsStore() })
      .overview(authorization.workspaceId, windowDays);
    return json(data);
  } catch {
    // Never log the request, header, raw credential, or database error.
    console.error("workspace_analytics_api_unavailable");
    return json({ error: "Analytics data is temporarily unavailable." }, 503);
  }
}
