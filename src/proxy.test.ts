import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

function request(path: string) {
  return new NextRequest("https://dashboard.example" + path);
}

describe("dashboard proxy public asset boundary", () => {
  it("allows the exact public loader without a dashboard session", async () => {
    const response = await proxy(request("/widget.js?key=pk_public"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("allows only the two published Aureum brand files without a dashboard session", async () => {
    for (const path of ["/brand/aureum-mark-512.webp", "/brand/aureum-mark-4096.webp?download=1"]) {
      const response = await proxy(request(path));
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it("keeps similarly named and private routes protected", async () => {
    for (const path of [
      "/widget.js-extra",
      "/brand/aureum-mark-512.webp.bak",
      "/brand/aureum-mark-4096.webp/extra",
      "/brand/other.webp",
      "/settings",
      "/settings/widget",
    ]) {
      const response = await proxy(request(path));
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe("https://dashboard.example/login");
    }
  });

  it("keeps public widget API requests available without a dashboard cookie", async () => {
    const response = await proxy(request("/api/widget/config?key=pk_public"));
    expect(response.status).toBe(200);
  });
});


