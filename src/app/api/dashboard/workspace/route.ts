import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { logActivity } from "@/lib/activity/log";

export const dynamic = "force-dynamic";

const TIMEZONES = Intl.supportedValuesOf("timeZone");

const UpdateSchema = z.strictObject({
  name: z.string().trim().min(2).max(100).optional(),
  timezone: z.string().refine((v) => TIMEZONES.includes(v), "Invalid timezone").optional(),
  logoUrl: z.string().url().max(500).nullable().optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const rows = (await db.query(
    "SELECT id, name, slug, logo_url, timezone, created_at FROM chatbot_workspaces WHERE id = $1 LIMIT 1",
    [session.workspaceId],
  )) as Array<{ id: string; name: string; slug: string; logo_url: string | null; timezone: string; created_at: string }>;

  if (!rows.length) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });

  const memberCount = (await db.query(
    "SELECT COUNT(*)::int AS count FROM chatbot_workspace_members WHERE workspace_id = $1",
    [session.workspaceId],
  )) as { count: number }[];

  return NextResponse.json({
    workspace: rows[0],
    memberCount: memberCount[0]?.count ?? 0,
    currentRole: session.role,
  });
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getSqlExecutor();
  const memberRows = (await db.query(
    "SELECT role FROM chatbot_workspace_members WHERE user_id = $1 AND workspace_id = $2",
    [session.userId, session.workspaceId],
  )) as { role: string }[];

  const role = memberRows[0]?.role;
  if (role !== "owner" && role !== "admin") {
    return NextResponse.json({ error: "Only owners and admins can update workspace settings" }, { status: 403 });
  }

  let body: z.infer<typeof UpdateSchema>;
  try {
    body = UpdateSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const updates: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (body.name !== undefined) {
    updates.push(`name = $${paramIndex++}`);
    values.push(body.name);
  }
  if (body.timezone !== undefined) {
    updates.push(`timezone = $${paramIndex++}`);
    values.push(body.timezone);
  }
  if (body.logoUrl !== undefined) {
    updates.push(`logo_url = $${paramIndex++}`);
    values.push(body.logoUrl);
  }

  if (!updates.length) {
    return NextResponse.json({ error: "No changes provided" }, { status: 400 });
  }

  values.push(session.workspaceId);
  await db.query(
    `UPDATE chatbot_workspaces SET ${updates.join(", ")} WHERE id = $${paramIndex}`,
    values,
  );

  void logActivity({
    workspaceId: session.workspaceId,
    actorUserId: session.userId,
    action: "workspace.settings.updated",
    resourceType: "workspace",
    resourceId: session.workspaceId,
    details: { fields: Object.keys(body).filter((k) => body[k as keyof typeof body] !== undefined) },
  });

  return NextResponse.json({ updated: true });
}

