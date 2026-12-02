import { beforeEach, describe, expect, it, vi } from "vitest";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";
import { getCurrentWorkspaceMembership } from "./db";
import { getIdentitySession, getSession } from "./session";

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("jose", () => ({ jwtVerify: vi.fn(), SignJWT: vi.fn() }));
vi.mock("./db", () => ({ getCurrentWorkspaceMembership: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(cookies).mockResolvedValue({
    get: () => ({ value: "signed-cookie" }),
  } as never);
  vi.mocked(jwtVerify).mockResolvedValue({
    payload: {
      userId: "user-1",
      workspaceId: "ws-1",
      role: "owner",
      expiresAt: "2026-12-09T00:00:00Z",
    },
  } as never);
  vi.mocked(getCurrentWorkspaceMembership).mockResolvedValue({
    workspaceId: "ws-1", workspaceName: "Aureum", role: "member",
    workspace: { id: "ws-1", name: "Aureum", slug: "aureum", created_at: "2026-12-01" },
  });
});

describe("live dashboard session", () => {
  it("does not query the database when no signed cookie exists", async () => {
    vi.mocked(cookies).mockResolvedValueOnce({ get: () => undefined } as never);
    expect(await getSession()).toBeUndefined();
    expect(getCurrentWorkspaceMembership).not.toHaveBeenCalled();
  });

  it("denies a still-valid JWT after its workspace membership is revoked", async () => {
    vi.mocked(getCurrentWorkspaceMembership).mockResolvedValueOnce(null);
    expect(await getSession()).toBeUndefined();
    expect(getCurrentWorkspaceMembership).toHaveBeenCalledWith("user-1", "ws-1");
    expect((await getIdentitySession())?.userId).toBe("user-1");
  });

  it("keeps an identity-only invite session out of dashboard workspace queries", async () => {
    vi.mocked(jwtVerify).mockResolvedValueOnce({
      payload: { userId: "user-1", workspaceId: "", role: "", expiresAt: "2026-12-09T00:00:00Z" },
    } as never);
    expect(await getSession()).toBeUndefined();
    expect(getCurrentWorkspaceMembership).not.toHaveBeenCalled();
  });

  it("uses the database role rather than a stale owner claim in the JWT", async () => {
    const session = await getSession();
    expect(session).toMatchObject({ userId: "user-1", workspaceId: "ws-1", role: "member" });
  });

  it("fails closed when the membership database is unavailable", async () => {
    vi.mocked(getCurrentWorkspaceMembership).mockRejectedValueOnce(new Error("database unavailable"));
    await expect(getSession()).rejects.toThrow("database unavailable");
  });

  it("denies an invalid token before the database query", async () => {
    vi.mocked(jwtVerify).mockRejectedValueOnce(new Error("bad signature"));
    expect(await getSession()).toBeUndefined();
    expect(getCurrentWorkspaceMembership).not.toHaveBeenCalled();
  });
});
