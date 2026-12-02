import { z } from "zod";
import { AgentRuntimePinSchema } from "@/lib/agents/contracts";
import { ChannelSchema } from "@/lib/platform/contract";
import { ConversationStatusSchema } from "@/lib/sessions/contracts";

export const CONVERSATION_CONTROL_VERSION = "aureum-conversation-control-2026-12-01.v1" as const;

export const ConversationControlFilterSchema = z.object({
  channel: ChannelSchema.optional(),
  status: ConversationStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ConversationControlFilter = z.infer<typeof ConversationControlFilterSchema>;

export const ConversationControlItemSchema = z.object({
  id: z.uuid(),
  channel: ChannelSchema,
  status: ConversationStatusSchema,
  messageCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  lastActivityAt: z.iso.datetime(),
  lastMessageAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  agent: AgentRuntimePinSchema,
  crmSync: z.object({
    status: z.enum(["pending", "processing", "succeeded", "dead"]).nullable(),
    attempts: z.number().int().nonnegative(),
    lastErrorCode: z.string().max(160).nullable(),
  }),
});
export type ConversationControlItem = z.infer<typeof ConversationControlItemSchema>;

export const ConversationControlSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  messages: z.number().int().nonnegative(),
  byStatus: z.object({
    active: z.number().int().nonnegative(),
    expired: z.number().int().nonnegative(),
    closed: z.number().int().nonnegative(),
  }),
  byChannel: z.object({
    website: z.number().int().nonnegative(),
    whatsapp: z.number().int().nonnegative(),
    messenger: z.number().int().nonnegative(),
    instagram: z.number().int().nonnegative(),
  }),
  crm: z.object({
    pending: z.number().int().nonnegative(),
    processing: z.number().int().nonnegative(),
    succeeded: z.number().int().nonnegative(),
    dead: z.number().int().nonnegative(),
  }),
});
export type ConversationControlSummary = z.infer<typeof ConversationControlSummarySchema>;

export const ConversationControlResultSchema = z.object({
  conversationControlVersion: z.literal(CONVERSATION_CONTROL_VERSION),
  generatedAt: z.iso.datetime(),
  filter: ConversationControlFilterSchema,
  summary: ConversationControlSummarySchema,
  conversations: z.array(ConversationControlItemSchema),
  privacy: z.object({
    includesMessageContent: z.literal(false),
    includesContactDetails: z.literal(false),
    includesSessionTokens: z.literal(false),
  }),
});
export type ConversationControlResult = z.infer<typeof ConversationControlResultSchema>;

export type ConversationControlStore = {
  summary(): Promise<ConversationControlSummary>;
  list(filter: ConversationControlFilter): Promise<ConversationControlItem[]>;
};
