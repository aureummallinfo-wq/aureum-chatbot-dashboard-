import { describe, expect, it } from "vitest";
import { canonicalWidgetOrigin, widgetScriptUrl } from "./deployment";

describe("widget installation URL", () => {
  it("uses a validated canonical HTTPS base instead of the request or preview origin", () => {
    expect(widgetScriptUrl("pk_abc", { NODE_ENV: "test", CHATBOT_PUBLIC_BASE_URL: "https://chat.aureummall.info/" } as NodeJS.ProcessEnv))
      .toBe("https://chat.aureummall.info/widget.js?key=pk_abc");
    expect(widgetScriptUrl("pk_a&b", { NODE_ENV: "test", CHATBOT_PUBLIC_BASE_URL: "https://chat.aureummall.info" } as NodeJS.ProcessEnv))
      .toBe("https://chat.aureummall.info/widget.js?key=pk_a%26b");
  });

  it.each([
    "http://localhost:3000",
    "https://chat.aureummall.info/path",
    "https://user:secret@chat.aureummall.info/",
    "https://chat.aureummall.info/?token=secret",
    "https://aureum-chatbot-dashboard-git-main-aureummallinfo.vercel.app/",
    "invalid",
  ])("falls back from unsafe or preview base %s", (value) => {
    expect(canonicalWidgetOrigin({ NODE_ENV: "test", CHATBOT_PUBLIC_BASE_URL: value } as NodeJS.ProcessEnv))
      .toBe("https://aureum-chatbot-dashboard.vercel.app");
  });
});


