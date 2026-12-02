import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { ensureWidgetTablesOnce, ensureWorkspacePublicKey } from "@/lib/widget/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session?.workspaceId) {
    return NextResponse.json(
      { error: "Not authenticated or no workspace." },
      { status: 401 },
    );
  }

  try {
    await ensureWidgetTablesOnce();
    const publicKey = await ensureWorkspacePublicKey(session.workspaceId);
    return NextResponse.json({ publicKey });
  } catch {
    return NextResponse.json(
      { error: "Failed to generate widget key." },
      { status: 500 },
    );
  }
}
