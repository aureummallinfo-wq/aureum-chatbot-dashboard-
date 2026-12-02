import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import {
  getSettingsSnapshot,
  updateProfileName,
  updateWorkspaceName,
} from "@/lib/settings/service";
import { GET } from "./route";
import { PATCH as patchWorkspace } from "./workspace/route";
import { PATCH as patchProfile } from "./profile/route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/settings/service", () => ({
  getSettingsSnapshot: vi.fn(),
  updateWorkspaceName: vi.fn(),
  updateProfileName: vi.fn(),
}));

const snapshot = {
  workspace: { id: "ws-1", name: "Aureum", slug: "aureum-1" },
  profile: { id: "user-1", name: "Aly", email: "aly@example.com" },
  membership: { role: "owner" },
  members: [{ id: "user-1", name: "Aly", email: "aly@example.com", role: "owner", joinedAt: "2026-12-01T00:00:00Z" }],
};

function request(
  body: string,
  headers: Record<string, string> = {},
  url = "https://dashboard.example.com/api/dashboard/settings/workspace",
) {
  return new Request(url, {
    method: "PATCH",
    headers: { origin: "https://dashboard.example.com", "content-type": "application/json", ...headers },
    body,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    workspaceId: "ws-1", userId: "user-1", role: "member",
  } as never);
  vi.mocked(getSettingsSnapshot).mockResolvedValue(snapshot as never);
  vi.mocked(updateWorkspaceName).mockResolvedValue(snapshot.workspace);
  vi.mocked(updateProfileName).mockResolvedValue(snapshot.profile);
});

describe("GET dashboard settings", () => {
  it("returns a no-store snapshot scoped to the session", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(snapshot);
    expect(getSettingsSnapshot).toHaveBeenCalledWith("ws-1", "user-1");
  });

  it("rejects anonymous and revoked sessions", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    expect((await GET()).status).toBe(401);
    expect(getSettingsSnapshot).not.toHaveBeenCalled();
    vi.mocked(getSettingsSnapshot).mockResolvedValueOnce(null);
    expect((await GET()).status).toBe(403);
  });

  it("returns sanitized 503 on database failure", async () => {
    vi.mocked(getSettingsSnapshot).mockRejectedValueOnce(new Error("private database URL"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(JSON.stringify(await response.json())).not.toContain("private database URL");
    } finally {
      log.mockRestore();
    }
  });
});

describe.each([
  ["workspace", patchWorkspace, updateWorkspaceName, { workspace: snapshot.workspace }],
  ["profile", patchProfile, updateProfileName, { profile: snapshot.profile }],
] as const)("PATCH %s settings", (subject, patch, update, result) => {
  it("saves a trimmed name for the current session and returns no-store data", async () => {
    const response = await patch(request('{"name":"  Better Name  "}'));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual(result);
    expect(update).toHaveBeenCalledWith("ws-1", "user-1", "Better Name");
  });

  it("rejects anonymous and revoked sessions", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    expect((await patch(request('{"name":"Better Name"}'))).status).toBe(401);
    expect(update).not.toHaveBeenCalled();
    vi.mocked(update).mockResolvedValueOnce(null as never);
    expect((await patch(request('{"name":"Better Name"}'))).status).toBe(403);
  });

  it.each([
    ['{"name":""}', 400],
    ['{"name":"A"}', 400],
    ['{"name":"Good","role":"owner"}', 400],
    ['{"name":37}', 400],
    ['not json', 400],
  ])("rejects invalid input %s", async (body, status) => {
    const response = await patch(request(body));
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects cross-origin and missing Origin, including same-site sibling origins", async () => {
    expect((await patch(request('{"name":"Good"}', { origin: "https://other.example.com" }))).status).toBe(403);
    expect((await patch(request('{"name":"Good"}', { origin: "" }))).status).toBe(403);
    expect((await patch(request('{"name":"Good"}', { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects unsupported content type and oversized JSON before mutation", async () => {
    expect((await patch(request('{"name":"Good"}', { "content-type": "text/plain" }))).status).toBe(415);
    expect((await patch(request(JSON.stringify({ name: "X".repeat(1100) })))).status).toBe(413);
    expect(update).not.toHaveBeenCalled();
  });

  it("does not leak a database error", async () => {
    vi.mocked(update).mockRejectedValueOnce(new Error("private database URL"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await patch(request('{"name":"Good"}'));
      expect(response.status).toBe(503);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(JSON.stringify(await response.json())).not.toContain("private database URL");
    } finally {
      log.mockRestore();
    }
  });
});
