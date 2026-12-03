import { describe, expect, it } from "vitest";
import { encodeActivityCursor, parseActivityFilters } from "./input";

const id = "f12b4517-1a65-4efb-bf69-34e31097d970";

describe("workspace activity filters", () => {
  it("accepts bounded filters and preserves submillisecond cursor precision", () => {
    const at = "2026-12-03T10:11:12.123456+00:00";
    const cursor = encodeActivityCursor(at, id);
    const filters = parseActivityFilters(new URLSearchParams({
      action: "team.member.role_changed", resource: "member", actor: id,
      limit: "50", cursor, from: "2026-12-01", to: "2026-12-03",
    }));
    expect(filters).toMatchObject({
      action: "team.member.role_changed", resource: "member", actor: id, limit: 50,
      cursor: { occurredAt: at, id },
      from: "2026-12-01T00:00:00.000Z", to: "2026-12-04T00:00:00.000Z",
    });
  });

  it.each([
    "knowledge.document.submitted",
    "knowledge.document.published",
    "knowledge.document.rejected",
    "knowledge.document.withdrawn",
  ])("accepts a knowledge review audit filter for %s", (action) => {
    const filters = parseActivityFilters(new URLSearchParams({ action, resource: "knowledge_document" }));
    expect(filters).toMatchObject({ action, resource: "knowledge_document" });
  });

  it.each([
    "limit=0", "limit=51", "limit=1&limit=2", "action=unknown",
    "actor=someone", "resource=secret", "cursor=bad!", "from=2026-02-30",
    "from=2024-01-01&to=2026-12-01", "from=2026-12-04&to=2026-12-01",
    "search=private", "to=2026-13-01",
  ])("rejects invalid or unbounded input %s", (query) => {
    expect(() => parseActivityFilters(new URLSearchParams(query))).toThrow();
  });

  it("rejects malformed cursor payload even when base64url encoded", () => {
    const bad = Buffer.from(JSON.stringify(["2026-12-01T00:00:00Z", "not-uuid"])).toString("base64url");
    expect(() => parseActivityFilters(new URLSearchParams({ cursor: bad }))).toThrow();
  });
});
