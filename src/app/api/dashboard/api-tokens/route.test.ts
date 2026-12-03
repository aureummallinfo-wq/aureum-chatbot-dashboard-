import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import {
  createWorkspaceApiToken, listWorkspaceApiTokens, revokeWorkspaceApiToken, rotateWorkspaceApiToken,
} from "@/lib/workspace-tokens/service";
import { GET, POST as create } from "./route";
import { DELETE as revoke } from "./[id]/route";
import { POST as rotate } from "./[id]/rotate/route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/workspace-tokens/service", () => ({
  createWorkspaceApiToken: vi.fn(), listWorkspaceApiTokens: vi.fn(),
  revokeWorkspaceApiToken: vi.fn(), rotateWorkspaceApiToken: vi.fn(),
}));

const id = "6637e524-6ca0-487b-a0d9-70560b1b08d2";
const url = "https://dashboard.example.com/api/dashboard/api-tokens";
const future = () => new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString();
const jsonRequest = (path: string, body: unknown, origin = "https://dashboard.example.com") =>
  new Request(url + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
const context = { params: Promise.resolve({ id }) };
const issued = { token: { id, name: "Analytics integration", prefix: "aur_live_ABCDEFGH" }, secret: "aur_live_" + "A".repeat(43) };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ userId: "owner-a", workspaceId: "workspace-a" } as never);
});

describe("dashboard workspace token routes", () => {
  it("requires a session and current owner/admin membership", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    expect((await GET()).status).toBe(401);
    expect(listWorkspaceApiTokens).not.toHaveBeenCalled();
    vi.mocked(listWorkspaceApiTokens).mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(403);
    vi.mocked(createWorkspaceApiToken).mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    expect((await create(jsonRequest("", { name: "Analytics integration", scope: "analytics:read", expiresAt: future() }))).status).toBe(403);
  });

  it("shows a created secret once with no-store and accepts only analytics read", async () => {
    vi.mocked(createWorkspaceApiToken).mockResolvedValueOnce({ ok: true, value: issued } as never);
    const response = await create(jsonRequest("", { name: "Analytics integration", scope: "analytics:read", expiresAt: future() }));
    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(issued);
    expect((await create(jsonRequest("", { name: "Admin", scope: "admin:write", expiresAt: future() }))).status).toBe(400);
    expect(createWorkspaceApiToken).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-site and oversized body before mutation", async () => {
    expect((await create(jsonRequest("", { name: "Analytics integration", scope: "analytics:read", expiresAt: future() }, "https://evil.example"))).status).toBe(403);
    const oversized = jsonRequest("", { name: "x".repeat(1500), scope: "analytics:read", expiresAt: future() });
    expect((await create(oversized)).status).toBe(413);
    expect(createWorkspaceApiToken).not.toHaveBeenCalled();
  });

  it("rotates by issuing a replacement and requires explicit old-token revocation", async () => {
    vi.mocked(rotateWorkspaceApiToken).mockResolvedValueOnce({ ok: true, value: issued } as never);
    const result = await rotate(jsonRequest("/" + id + "/rotate", { expiresAt: future() }), context);
    expect(result.status).toBe(201);
    expect(await result.json()).toEqual(issued);
    expect(rotateWorkspaceApiToken).toHaveBeenCalledWith("workspace-a", "owner-a", id, expect.any(String));
    expect(revokeWorkspaceApiToken).not.toHaveBeenCalled();
  });

  it("rejects cross-origin revocation and returns a safe token summary after success", async () => {
    const badRequest = new Request(url + "/" + id, { method: "DELETE", headers: { origin: "https://evil.example" } });
    expect((await revoke(badRequest, context)).status).toBe(403);
    expect(revokeWorkspaceApiToken).not.toHaveBeenCalled();
    vi.mocked(revokeWorkspaceApiToken).mockResolvedValueOnce({ ok: true, value: issued.token } as never);
    const request = new Request(url + "/" + id, { method: "DELETE", headers: { origin: "https://dashboard.example.com" } });
    expect((await revoke(request, context)).status).toBe(200);
    expect(revokeWorkspaceApiToken).toHaveBeenCalledWith("workspace-a", "owner-a", id);
  });

  it("fails closed before migration 0011 and never exposes a generated secret", async () => {
    vi.mocked(createWorkspaceApiToken).mockRejectedValueOnce(new Error("relation chatbot_workspace_tokens does not exist"));
    const response = await create(jsonRequest("", { name: "Analytics integration", scope: "analytics:read", expiresAt: future() }));
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = JSON.stringify(await response.json());
    expect(body).not.toContain("chatbot_workspace_tokens");
    expect(body).not.toContain("secret");
  });
});
