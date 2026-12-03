import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { GET, PUT } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ ensureWidgetTablesOnce: vi.fn() }));

const query = vi.fn();
const settingsRow = {
  widget_bot_name: "Aureum Concierge",
  widget_welcome_message: "Welcome",
  widget_primary_color: "#c8a951",
  widget_avatar_url: null,
};
function updateRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://aureum-chatbot-dashboard.vercel.app/api/widget/settings", {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "origin": "https://aureum-chatbot-dashboard.vercel.app",
      "host": "aureum-chatbot-dashboard.vercel.app",
      "sec-fetch-site": "same-origin",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    userId: "user-1", workspaceId: "workspace-1", role: "member",
  } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
  query.mockImplementation(async (sql: string) => {
    if (sql.startsWith("SELECT role FROM chatbot_workspace_members")) return [{ role: "owner" }];
    return [settingsRow];
  });
});

describe("widget settings route", () => {
  it("requires a session and does not query workspace for unauthenticated requests", async () => {
    vi.mocked(getSession).mockResolvedValue(undefined);
    expect((await GET()).status).toBe(401);
    expect((await PUT(updateRequest({ botName: "Changed" }))).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("reads only the current workspace and denies revoked membership", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      botName: "Aureum Concierge", welcomeMessage: "Welcome", primaryColor: "#c8a951", avatarUrl: null, canEdit: true,
    });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = $1 AND workspace_id = $2"),
      ["user-1", "workspace-1"],
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE id = $1 LIMIT 1"),
      ["workspace-1"],
    );

    query.mockResolvedValueOnce([{ role: "member" }]);
    const memberResponse = await GET();
    expect((await memberResponse.json()).canEdit).toBe(false);

    query.mockResolvedValueOnce([]);
    expect((await GET()).status).toBe(403);
  });

  it("allows only current owner/admin membership to save, ignoring stale cookie role", async () => {
    vi.mocked(getSession).mockResolvedValue({
      userId: "user-1", workspaceId: "workspace-1", role: "owner",
    } as never);
    query.mockResolvedValueOnce([{ role: "member" }]);
    expect((await PUT(updateRequest({ botName: "Changed" }))).status).toBe(403);
    expect(ensureWidgetTablesOnce).not.toHaveBeenCalled();

    query.mockResolvedValueOnce([{ role: "admin" }]);
    const response = await PUT(updateRequest({ botName: "New concierge", primaryColor: "#C8A951" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      updated: true,
      settings: { botName: "Aureum Concierge", welcomeMessage: "Welcome", primaryColor: "#c8a951", avatarUrl: null },
    });
    const [sql, args] = query.mock.calls.at(-1) as [string, unknown[]];
    expect(sql).toContain("widget_bot_name IS DISTINCT FROM $1");
    expect(sql).toContain("widget_primary_color IS DISTINCT FROM $2");
    expect(sql).toContain("FROM changed JOIN logged ON true");
    expect(sql).toContain("AND NOT EXISTS (SELECT 1 FROM changed)");
    expect(args).toEqual([
      "New concierge", "#c8a951", "workspace-1", "user-1",
      JSON.stringify({ submittedFields: ["botName", "primaryColor"] }),
    ]);
    expect(args[4]).not.toContain("New concierge");
  });

  it.each([
    { origin: "https://attacker.example", host: "aureum-chatbot-dashboard.vercel.app" },
    { origin: "https://aureum-chatbot-dashboard.vercel.app", host: "attacker.example" },
    { origin: "", host: "aureum-chatbot-dashboard.vercel.app" },
  ])("rejects cross-origin or missing origin before database access", async ({ origin, host }) => {
    const response = await PUT(updateRequest({ botName: "Changed" }, { origin, host }));
    expect(response.status).toBe(403);
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects invalid content type, large bodies, unknown fields and unsafe avatar URLs", async () => {
    expect((await PUT(updateRequest({ botName: "Changed" }, { "content-type": "text/plain" }))).status).toBe(415);
    expect((await PUT(updateRequest({ botName: "x".repeat(5000) }))).status).toBe(413);
    expect((await PUT(updateRequest({ botName: "Changed", role: "owner" }))).status).toBe(400);
    expect((await PUT(updateRequest({ botName: "" }))).status).toBe(400);
    expect((await PUT(updateRequest({ primaryColor: "red" }))).status).toBe(400);
    expect((await PUT(updateRequest({ avatarUrl: "javascript:alert(1)" }))).status).toBe(400);
  });

  it("fails without leaking database details", async () => {
    query.mockRejectedValueOnce(new Error("private Neon URL"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(JSON.stringify(await response.json())).not.toContain("private Neon URL");
      expect(log).toHaveBeenCalledWith("widget_settings_unavailable", { error: "Error" });
    } finally {
      log.mockRestore();
    }
  });
});
