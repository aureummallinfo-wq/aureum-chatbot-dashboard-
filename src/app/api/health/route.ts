import { NextResponse } from "next/server";
import { getSqlExecutor } from "@/lib/db/neon";

export const dynamic = "force-dynamic";

export async function GET() {
  const start = Date.now();
  let dbOk = false;

  try {
    const db = getSqlExecutor();
    const rows = (await db.query("SELECT 1 AS ok")) as { ok: number }[];
    dbOk = rows[0]?.ok === 1;
  } catch {
    dbOk = false;
  }

  const latency = Date.now() - start;
  const status = dbOk ? 200 : 503;

  return NextResponse.json(
    {
      status: dbOk ? "healthy" : "degraded",
      timestamp: new Date().toISOString(),
      db: dbOk ? "connected" : "unreachable",
      latencyMs: latency,
    },
    { status },
  );
}

