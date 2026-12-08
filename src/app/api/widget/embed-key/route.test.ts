import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce, ensureWorkspacePublicKey } from "@/lib/widget/db";
import { widgetScriptUrl } from "@/lib/widget/deployment";
import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({
  ensureWidgetTablesOnce: vi.fn(), ensureWorkspacePublicKey: vi.fn(),
}));
vi.mock("@/lib/widget/deployment", () => ({ widgetScriptUrl: vi.fn() }));

const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    userId: "user-1", workspaceId: "workspace-1", role: "member",
  } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  query.mockResolvedValue([{ role: "member" }]);
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
  vi.mocked(ensureWorkspacePublicKey).mockResolvedValue("pk_public" as never);
  vi.mocked(widgetScriptUrl).mockReturnValue("https://aureum-chatbot-dashboard.vercel.app/widget.js?key=pk_public");
});

describe("widget embed key route", () => {
  it("requires a session", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects revoked membership before issuing a public key", async () => {
    query.mockResolvedValueOnce([]);
    const response = await GET();
    expect(response.status).toBe(403);
    expect(ensureWorkspacePublicKey).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = $1 AND workspace_id = $2"),
      ["user-1", "workspace-1"],
    );
  });

  it("returns the current workspace key with canonical script URL, not request origin", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      publicKey: "pk_public",
      scriptUrl: "https://aureum-chatbot-dashboard.vercel.app/widget.js?key=pk_public",
    });
    expect(ensureWorkspacePublicKey).toHaveBeenCalledWith("workspace-1");
    expect(widgetScriptUrl).toHaveBeenCalledWith("pk_public");
  });

  it("does not leak internal failures or keys", async () => {
    vi.mocked(ensureWorkspacePublicKey).mockRejectedValueOnce(new Error("private DB secret"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(JSON.stringify(await response.json())).not.toContain("private DB secret");
      expect(log).toHaveBeenCalledWith("widget_embed_key_unavailable", { error: "Error" });
    } finally {
      log.mockRestore();
    }
  });
});


