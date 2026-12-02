import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

function luminance(hex: string) {
  const channels = hex.match(/[a-f\d]{2}/gi)?.map((channel) => Number.parseInt(channel, 16) / 255) ?? [];
  const linear = channels.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)].sort((left, right) => right - left);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

describe("Goal 08 security and accessibility baseline", () => {
  it("emits the required production security headers", async () => {
    const configUrl = pathToFileURL(path.join(process.cwd(), "next.config.mjs")).href;
    const configModule = await import(configUrl);
    const headers = Object.fromEntries(
      (configModule.securityHeaders as Array<{ key: string; value: string }>).map((header) => [header.key, header.value]),
    );
    expect(configModule.default.poweredByHeader).toBe(false);
    expect(headers).toMatchObject({
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
    });
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(headers["Content-Security-Policy"]).toContain("object-src 'none'");
    expect(headers["Content-Security-Policy"]).not.toContain("'unsafe-eval'");
  });

  it("provides keyboard navigation and reduced-motion safeguards", () => {
    const layout = fs.readFileSync(path.join(process.cwd(), "src/app/layout.tsx"), "utf8");
    const page = fs.readFileSync(path.join(process.cwd(), "src/app/page.tsx"), "utf8");
    const styles = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(layout).toContain('href="#main-content"');
    expect(page).toContain('id="main-content"');
    expect(styles).toContain(":focus-visible");
    expect(styles).toContain("prefers-reduced-motion: reduce");
  });

  it("keeps core small-text color pairs above WCAG AA contrast", () => {
    expect(contrast("#7a5a1f", "#f7f4ee")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#6f675b", "#f7f4ee")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#245f47", "#dcece4")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#244b76", "#dce8f4")).toBeGreaterThanOrEqual(4.5);
  });
});
