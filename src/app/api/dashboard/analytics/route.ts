import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { getWidgetAnalyticsStore } from "@/lib/analytics/widget-store";
import { createWidgetAnalyticsService } from "@/lib/analytics/widget-service";
import type { WidgetAnalyticsWindowDays } from "@/lib/analytics/widget-contracts";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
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
  const session = await getSession();
  if (!session?.workspaceId) return json({ error: "Not authenticated." }, 401);
  const windowDays = parseWindow(request);
  if (windowDays === null) return json({ error: "Choose a 7, 30, or 90 day window." }, 400);

  try {
    await ensureWidgetTablesOnce();
    const data = await createWidgetAnalyticsService({ store: getWidgetAnalyticsStore() })
      .overview(session.workspaceId, windowDays);
    return json(data);
  } catch (cause) {
    console.error("dashboard_analytics_unavailable", { error: cause instanceof Error ? cause.name : "unknown" });
    return json({ error: "Analytics data is temporarily unavailable." }, 503);
  }
}
