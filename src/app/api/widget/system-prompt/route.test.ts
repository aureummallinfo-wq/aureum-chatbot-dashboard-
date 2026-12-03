import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { sameDashboardOrigin } from "@/lib/auth/origin";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { PUT } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/origin", () => ({ sameDashboardOrigin: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ ensureWidgetTablesOnce: vi.fn() }));
const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    userId: "owner-1", workspaceId: "workspace-1", role: "owner",
  } as never);
  vi.mocked(sameDashboardOrigin).mockReturnValue(true);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
});

function request(prompt: string) {
  return new Request("https://dashboard.example.com/api/widget/system-prompt", {
    method: "PUT", body: JSON.stringify({ systemPrompt: prompt }),
  });
}

describe("widget prompt activity", () => {
  it("only writes an event when prompt differs and never interpolates its content", async () => {
    query.mockResolvedValueOnce([{ id: "workspace-1" }]);
    expect((await PUT(request("Private instruction"))).status).toBe(200);
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("widget_system_prompt IS DISTINCT FROM $1");
    expect(sql).toContain("AND NOT EXISTS (SELECT 1 FROM changed)");
    expect(sql).toContain("FROM changed JOIN logged ON true");
    expect(sql).toContain("'widget.prompt.updated'");
    expect(sql).not.toContain("Private instruction");
    expect(args).toEqual(["Private instruction", "workspace-1", "owner-1"]);
  });

  it("denies a stale owner session if the current membership no longer authorizes the update", async () => {
    query.mockResolvedValueOnce([]);
    expect((await PUT(request("Private instruction"))).status).toBe(403);
    expect(query.mock.calls[0][0]).toContain("actor.role IN ('owner', 'admin')");
  });
});
