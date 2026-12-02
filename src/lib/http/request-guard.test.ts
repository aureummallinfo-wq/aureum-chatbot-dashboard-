import { describe, expect, it } from "vitest";
import {
  HttpRequestGuardError,
  assertRequestOriginAllowed,
  corsHeadersForRequest,
  readJsonRequest,
} from "@/lib/http/request-guard";

const environment = {
  NODE_ENV: "test",
  CHATBOT_ALLOWED_ORIGINS: "https://aureummall.info,https://www.aureummall.info",
} satisfies NodeJS.ProcessEnv;

describe("Goal 08 public request boundary", () => {
  it("accepts bounded JSON from an allowed website origin", async () => {
    const request = new Request("https://chat.aureummall.info/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://aureummall.info" },
      body: JSON.stringify({ channel: "website" }),
    });

    await expect(readJsonRequest(request, { maxBytes: 1_024, requireAllowedOrigin: true, environment }))
      .resolves.toEqual({ channel: "website" });
  });

  it("rejects disallowed origins without reflecting them in CORS", () => {
    const request = new Request("https://chat.aureummall.info/api/conversations", {
      headers: { Origin: "https://malicious.example" },
    });
    expect(() => assertRequestOriginAllowed(request, environment)).toThrowError(HttpRequestGuardError);
    expect(corsHeadersForRequest(request, environment)["Access-Control-Allow-Origin"]).toBeUndefined();
  });

  it("reflects only a configured origin", () => {
    const request = new Request("https://chat.aureummall.info/api/conversations", {
      headers: { Origin: "https://www.aureummall.info" },
    });
    expect(corsHeadersForRequest(request, environment)).toMatchObject({
      "Access-Control-Allow-Origin": "https://www.aureummall.info",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      Vary: "Origin",
    });
  });

  it("rejects non-JSON and oversized bodies before service execution", async () => {
    const wrongType = new Request("https://chat.aureummall.info/api/chat", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });
    await expect(readJsonRequest(wrongType, { maxBytes: 32 })).rejects.toMatchObject({
      status: 415,
      code: "invalid_content_type",
    });

    const oversized = new Request("https://chat.aureummall.info/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "x".repeat(100) }),
    });
    await expect(readJsonRequest(oversized, { maxBytes: 32 })).rejects.toMatchObject({
      status: 413,
      code: "payload_too_large",
    });
  });
});
