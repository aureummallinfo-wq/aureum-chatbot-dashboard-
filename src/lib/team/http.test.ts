import { describe, expect, it } from "vitest";
import { readInviteInput, readRoleInput, teamRequestError } from "./http";

function request(body: unknown, options: { origin?: string; type?: string; site?: string } = {}) {
  return new Request("https://dashboard.example.com/api/dashboard/team", {
    method: "POST",
    headers: {
      "content-type": options.type ?? "application/json",
      ...(options.origin === undefined ? { origin: "https://dashboard.example.com" } : options.origin ? { origin: options.origin } : {}),
      ...(options.site ? { "sec-fetch-site": options.site } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("Team mutation requests", () => {
  it("normalizes invited email and enforces the exact role payload", async () => {
    expect(await readInviteInput(request({ email: "  Person@Example.COM ", role: "member" })))
      .toEqual({ email: "person@example.com", role: "member" });
    await expect(readInviteInput(request({ email: "person@example.com", role: "owner" }))).rejects.toThrow();
    await expect(readRoleInput(request({ role: "admin", unexpected: "x" }))).rejects.toThrow();
  });

  it("rejects missing or cross-site Origin, including browser cross-site metadata", async () => {
    for (const options of [
      { origin: "" },
      { origin: "https://evil.example" },
      { origin: "https://dashboard.example.com", site: "cross-site" },
    ]) {
      const failure = await readInviteInput(request({ email: "person@example.com", role: "member" }, options))
        .catch((cause: unknown) => cause);
      expect(teamRequestError(failure)?.status).toBe(403);
    }
  });

  it("bounds JSON bodies and requires JSON content type", async () => {
    const large = request({ email: "a".repeat(1100) + "@example.com", role: "member" });
    const tooLarge = await readInviteInput(large).catch((cause: unknown) => cause);
    expect(teamRequestError(tooLarge)?.status).toBe(413);
    const wrongType = await readInviteInput(request({ email: "person@example.com", role: "member" }, { type: "text/plain" }))
      .catch((cause: unknown) => cause);
    expect(teamRequestError(wrongType)?.status).toBe(415);
  });
});
