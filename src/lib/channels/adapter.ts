import type { Channel } from "@/lib/platform/contract";

export type InboundMessage = {
  channel: Channel;
  externalConversationId: string;
  externalUserId: string;
  text: string;
  timestamp: Date;
  metadata: Record<string, unknown>;
};

export type OutboundMessage = {
  channel: Channel;
  externalConversationId: string;
  externalUserId: string;
  text: string;
  metadata?: Record<string, unknown>;
};

export type DeliveryResult = {
  delivered: boolean;
  externalMessageId?: string;
  error?: string;
};

export type ChannelAdapter = {
  readonly channel: Channel;
  parseInbound(rawPayload: unknown): InboundMessage | null;
  sendMessage(message: OutboundMessage): Promise<DeliveryResult>;
  verifyWebhook(request: Request): Promise<boolean>;
};

export type ChannelRegistry = {
  get(channel: Channel): ChannelAdapter | undefined;
  register(adapter: ChannelAdapter): void;
  active(): readonly ChannelAdapter[];
};

export function createChannelRegistry(): ChannelRegistry {
  const adapters = new Map<Channel, ChannelAdapter>();

  return {
    get(channel) {
      return adapters.get(channel);
    },
    register(adapter) {
      adapters.set(adapter.channel, adapter);
    },
    active() {
      return Array.from(adapters.values());
    },
  };
}

