import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActivityEventRow } from "./activity-dashboard";

describe("ActivityEventRow", () => {
  it("renders an actual audit event with its accessible timestamp", () => {
    const markup = renderToStaticMarkup(createElement(ActivityEventRow, {
      event: {
        id: "f85743e6-445e-4816-a083-78fc9a351f9d",
        action: "team.member.role_changed",
        resourceType: "member",
        resourceId: "74e01b58-e612-4f8b-b6f0-294bd2ed7d03",
        actor: { id: "e66779ab-abcf-43bd-95b4-f288636de43c", name: "Ayesha Khan" },
        details: { fromRole: "member", toRole: "admin" },
        occurredAt: "2026-12-03T02:30:00.000Z",
      },
      onOpen: () => {},
    }));

    expect(markup).toContain("Member role changed");
    expect(markup).toContain("Ayesha Khan");
    expect(markup).toContain('aria-label="Member role changed by Ayesha Khan at ');
    expect(markup).toContain('dateTime="2026-12-03T02:30:00.000Z"');
  });
});
