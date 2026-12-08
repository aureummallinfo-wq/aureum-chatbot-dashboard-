import { createHmac, timingSafeEqual } from "node:crypto";
import type { ChannelAdapter, InboundMessage, OutboundMessage, DeliveryResult } from "./adapter";

type WhatsAppWebhookMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
};

type WhatsAppWebhookValue = {
  messages?: WhatsAppWebhookMessage[];
  metadata?: { phone_number_id?: string };
};

type WhatsAppWebhookPayload = {
  entry?: Array<{ changes?: Array<{ value?: WhatsAppWebhookValue }> }>;
};

export function parseWhatsAppInboundMessages(rawPayload: unknown): InboundMessage[] {
  if (!rawPayload || typeof rawPayload !== "object") return [];
  const payload = rawPayload as WhatsAppWebhookPayload;
  const messages: InboundMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      for (const message of value?.messages ?? []) {
        if (
          message.type !== "text"
          || typeof message.id !== "string"
          || typeof message.from !== "string"
          || typeof message.text?.body !== "string"
          || !message.text.body.trim()
        ) continue;
        const timestamp = Number(message.timestamp);
        messages.push({
          channel: "whatsapp",
          externalConversationId: message.from,
          externalUserId: message.from,
          text: message.text.body.trim().slice(0, 2_000),
          timestamp: Number.isFinite(timestamp) ? new Date(timestamp * 1000) : new Date(),
          metadata: {
            messageId: message.id,
            phoneNumberId: value?.metadata?.phone_number_id,
          },
        });
      }
    }
  }
  return messages;
}

export function createWhatsAppAdapter(config: {
  phoneNumberId: string;
  accessToken: string;
  verifyToken: string;
  appSecret: string;
}): ChannelAdapter {
  return {
    channel: "whatsapp",

    parseInbound(rawPayload: unknown): InboundMessage | null {
      return parseWhatsAppInboundMessages(rawPayload)[0] ?? null;
    },

    async sendMessage(message: OutboundMessage): Promise<DeliveryResult> {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/${config.phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: message.externalUserId,
            type: "text",
            text: { body: message.text.slice(0, 4_096) },
          }),
        },
      );

      if (!response.ok) {
        return { delivered: false, error: `WhatsApp delivery failed (${response.status}).` };
      }

      const data = (await response.json()) as { messages?: Array<{ id?: string }> };
      return { delivered: true, externalMessageId: data.messages?.[0]?.id };
    },

    async verifyWebhook(request: Request): Promise<boolean> {
      const url = new URL(request.url);
      if (request.method === "GET") {
        return url.searchParams.get("hub.mode") === "subscribe"
          && url.searchParams.get("hub.verify_token") === config.verifyToken;
      }

      const signature = request.headers.get("x-hub-signature-256") ?? "";
      if (!/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
      const body = await request.clone().text();
      const expected = createHmac("sha256", config.appSecret).update(body).digest("hex");
      const supplied = signature.slice("sha256=".length);
      return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(supplied, "hex"));
    },
  };
}

