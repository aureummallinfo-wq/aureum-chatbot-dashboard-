import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createWhatsAppAdapter, parseWhatsAppInboundMessages } from "./whatsapp";

const config = {
  phoneNumberId: "phone-123",
  accessToken: "access-token",
  verifyToken: "verify-token",
  appSecret: "app-secret",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("WhatsApp channel adapter", () => {
  it("parses every text message in a batched webhook", () => {
    const messages = parseWhatsAppInboundMessages({
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: "phone-123" },
        messages: [
          { id: "wamid-1", from: "923001234567", timestamp: "1730000000", type: "text", text: { body: "Hello" } },
          { id: "wamid-2", from: "923001234567", timestamp: "1730000001", type: "text", text: { body: "What is the price?" } },
          { id: "reaction-1", from: "923001234567", type: "reaction" },
        ],
      } }] }],
    });

    expect(messages).toHaveLength(2);
    expect(messages[1]).toMatchObject({
      externalConversationId: "923001234567",
      externalUserId: "923001234567",
      text: "What is the price?",
      metadata: { messageId: "wamid-2", phoneNumberId: "phone-123" },
    });
  });

  it("verifies Meta's POST signature over the raw request body", async () => {
    const adapter = createWhatsAppAdapter(config);
    const body = JSON.stringify({ object: "whatsapp_business_account" });
    const signature = createHmac("sha256", config.appSecret).update(body).digest("hex");

    const valid = await adapter.verifyWebhook(new Request("https://example.test/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": `sha256=${signature}` },
      body,
    }));
    const invalid = await adapter.verifyWebhook(new Request("https://example.test/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": `sha256=${"0".repeat(64)}` },
      body,
    }));

    expect(valid).toBe(true);
    expect(invalid).toBe(false);
  });

  it("sends a bounded text reply through the Cloud API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: "out-1" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const adapter = createWhatsAppAdapter(config);
    const result = await adapter.sendMessage({
      channel: "whatsapp",
      externalConversationId: "923001234567",
      externalUserId: "923001234567",
      text: "Hello",
    });

    expect(result).toEqual({ delivered: true, externalMessageId: "out-1" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://graph.facebook.com/v21.0/phone-123/messages",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer access-token" }),
      }),
    );
  });
});

