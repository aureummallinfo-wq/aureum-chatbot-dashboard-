import { NextResponse } from "next/server";
import { getSqlExecutor } from "@/lib/db/neon";
import { bearerToken, secretsMatch } from "@/lib/http/internal-auth";
import { buildPlatformTopology } from "@/lib/platform/topology";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!secretsMatch(bearerToken(request), process.env.CHATBOT_OPERATIONS_SECRET)) {
    return NextResponse.json(
      { error: { code: "unauthorized" } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const identity = await getSqlExecutor().identity();
    return NextResponse.json(buildPlatformTopology(identity), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("platform_topology_failed", { error: error instanceof Error ? error.name : "unknown" });
    return NextResponse.json(
      { error: { code: "platform_topology_unavailable", message: "Central platform topology is not ready." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
