import { describe, expect, it, vi } from "vitest";
import { authenticateStudioRequest, hashStudioApiKey } from "@/lib/studio/auth";
import type { StudioPrincipal } from "@/lib/studio/contracts";

const principal: StudioPrincipal = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@example.com",
  displayName: "Named Administrator",
  role: "content_editor",
  status: "active",
};

describe("Studio request authentication", () => {
  it("hashes API keys deterministically without retaining the raw value", () => {
    const token = `aureum_admin_${"a".repeat(40)}`;
    expect(hashStudioApiKey(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashStudioApiKey(token)).toBe(hashStudioApiKey(token));
    expect(hashStudioApiKey(token)).not.toContain(token);
  });

  it("resolves an active principal and enforces the requested permission", async () => {
    const principalByKeyHash = vi.fn(async () => principal);
    const request = new Request("https://studio.example.com/api", {
      headers: { Authorization: `Bearer aureum_admin_${"b".repeat(40)}` },
    });
    await expect(authenticateStudioRequest(request, "documents.write", { principalByKeyHash })).resolves.toEqual(principal);
    expect(principalByKeyHash).toHaveBeenCalledWith(expect.stringMatching(/^[a-f0-9]{64}$/));
  });

  it("denies a valid principal that lacks the permission", async () => {
    const request = new Request("https://studio.example.com/api", {
      headers: { Authorization: `Bearer aureum_admin_${"c".repeat(40)}` },
    });
    await expect(authenticateStudioRequest(request, "releases.approve", { principalByKeyHash: async () => principal }))
      .rejects.toMatchObject({ status: 403, code: "studio_permission_denied" });
  });

  it("fails closed for missing, invalid, or disabled credentials", async () => {
    const noHeader = new Request("https://studio.example.com/api");
    await expect(authenticateStudioRequest(noHeader, "studio.read", { principalByKeyHash: vi.fn() }))
      .rejects.toMatchObject({ status: 401, code: "studio_auth_required" });
    const disabledRequest = new Request("https://studio.example.com/api", {
      headers: { Authorization: `Bearer aureum_admin_${"d".repeat(40)}` },
    });
    await expect(authenticateStudioRequest(disabledRequest, "studio.read", {
      principalByKeyHash: async () => ({ ...principal, status: "disabled" }),
    })).rejects.toMatchObject({ status: 401, code: "studio_auth_invalid" });
  });
});
