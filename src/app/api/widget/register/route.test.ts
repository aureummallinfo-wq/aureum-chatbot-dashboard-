import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerWidgetLead } from "@/lib/widget/registration-service";
import { POST, OPTIONS } from "./route";

vi.mock("@/lib/widget/registration-service", () => ({ registerWidgetLead: vi.fn() }));

const key = "pk_" + "a".repeat(32);
const nonce = "z".repeat(43);
const originalOrigins = process.env.CHATBOT_ALLOWED_ORIGINS;

function request(origin = "https://aureummall.info", body: unknown = {}) {
  return new Request("https://dashboard.example/api/widget/register", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ workspaceKey: key, registrationNonce: nonce, name: "Visitor", phone: "03001234567", consent: true, ...body as object }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.CHATBOT_ALLOWED_ORIGINS = "https://aureummall.info";
  vi.mocked(registerWidgetLead).mockResolvedValue({
    conversationId: "11111111-1111-4111-8111-111111111111",
    sessionToken: "x".repeat(43), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    crmSync: { eventId: "22222222-2222-4222-8222-222222222222", status: "pending" },
  });
});

afterEach(() => {
  if (originalOrigins === undefined) delete process.env.CHATBOT_ALLOWED_ORIGINS;
  else process.env.CHATBOT_ALLOWED_ORIGINS = originalOrigins;
});

describe("POST /api/widget/register", () => {
  it("returns an idempotent lead-bound session only to an allowed website origin", async () => {
    const response = await POST(request());
    expect(response.status).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Vary")).toBe("Origin");
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://aureummall.info");
    expect(await response.json()).toMatchObject({ sessionToken: "x".repeat(43), crmSync: { status: "pending" } });
    expect(registerWidgetLead).toHaveBeenCalledTimes(1);
  });

  it("denies disallowed or absent Origin before reading PII", async () => {
    expect((await POST(request("https://evil.example"))).status).toBe(403);
    expect((await POST(request(""))).status).toBe(403);
    expect(registerWidgetLead).not.toHaveBeenCalled();
    const preflight = await OPTIONS(new Request("https://dashboard.example/api/widget/register", {
      method: "OPTIONS", headers: { Origin: "https://aureummall.info" },
    }));
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("fails closed without exposing a generated secret when the migration is absent", async () => {
    vi.mocked(registerWidgetLead).mockRejectedValueOnce(new Error("relation chatbot_widget_conversations missing"));
    const response = await POST(request());
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).not.toContain("relation");
    expect(text).not.toContain("sessionToken");
  });
});


