import { NextResponse } from "next/server";
import { getSqlExecutor } from "@/lib/db/neon";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { OPERATIONS_WINDOW_MINUTES } from "@/lib/operations/contracts";
import { getOperationsStore } from "@/lib/operations/neon-store";
import { openAIModelReliabilityStatus } from "@/lib/ai/openai-responses";
import { conversationTurnCapacity } from "@/lib/reliability/runtime";
import { runReliabilityStatus } from "@/lib/reliability/status";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json(
      { error: { code: "unauthorized" } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = new Date();
  const report = await runReliabilityStatus({
    database: getSqlExecutor(),
    operationsSnapshot: () => getOperationsStore().snapshot({
      now,
      windowMinutes: OPERATIONS_WINDOW_MINUTES,
      staleTurnBefore: new Date(now.getTime() - 2 * 60_000),
    }),
    provider: () => openAIModelReliabilityStatus(),
    conversationCapacity: conversationTurnCapacity,
    now: () => now,
  });
  return NextResponse.json(report, {
    status: report.available ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
