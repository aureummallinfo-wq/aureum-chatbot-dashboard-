import { NextResponse } from "next/server";
import { getSqlExecutor } from "@/lib/db/neon";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { runReleaseReadiness } from "@/lib/release/readiness";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json(
      { error: { code: "unauthorized" } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const report = await runReleaseReadiness({
    database: () => getSqlExecutor(),
  });
  return NextResponse.json(report, {
    status: report.ready ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
