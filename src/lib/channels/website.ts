import type { ChannelAdapter, InboundMessage, OutboundMessage, DeliveryResult } from "./adapter";

export const websiteAdapter: ChannelAdapter = {
  channel: "website",

  parseInbound(rawPayload: unknown): InboundMessage | null {
    if (!rawPayload || typeof rawPayload !== "object") return null;
    const payload = rawPayload as Record<string, unknown>;
    if (typeof payload.message !== "string" || typeof payload.conversationId !== "string") return null;

    return {
      channel: "website",
      externalConversationId: payload.conversationId as string,
      externalUserId: (payload.sessionToken as string) ?? "",
      text: payload.message as string,
      timestamp: new Date(),
      metadata: {
        turnId: payload.turnId,
        workspaceKey: payload.workspaceKey,
      },
    };
  },

  async sendMessage(message: OutboundMessage): Promise<DeliveryResult> {
    return {
      delivered: true,
      externalMessageId: crypto.randomUUID(),
    };
  },

  async verifyWebhook(): Promise<boolean> {
    return true;
  },
};

