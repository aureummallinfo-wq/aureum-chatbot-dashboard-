import { z } from "zod";
import { AgentRuntimePinSchema, type AgentRuntimePin } from "@/lib/agents/contracts";
import { ChannelSchema, RegistrationSchema, type EventEnvelope } from "@/lib/platform/contract";

export const SESSION_IDLE_TIMEOUT_MINUTES = 30 as const;
export const TURN_CLAIM_TIMEOUT_SECONDS = 60 as const;
export const SESSION_CONTRACT_VERSION = "aureum-session-contract-2026-11-30.v2" as const;

export const ConversationStatusSchema = z.enum(["active", "expired", "closed"]);
export const MessageRoleSchema = z.enum(["user", "assistant", "system"]);

export const ConversationSchema = z.object({
  id: z.uuid(),
  channel: ChannelSchema,
  status: ConversationStatusSchema,
  nextSequence: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  lastActivityAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
  agent: AgentRuntimePinSchema,
});

export type Conversation = z.infer<typeof ConversationSchema>;

export const TranscriptMessageSchema = z.object({
  id: z.uuid(),
  conversationId: z.uuid(),
  sequence: z.number().int().positive(),
  role: MessageRoleSchema,
  content: z.string().min(1).max(4_000),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});

export type TranscriptMessage = z.infer<typeof TranscriptMessageSchema>;

export const CreateConversationRequestSchema = RegistrationSchema;

export const ConversationTurnRequestSchema = z.object({
  turnId: z.uuid(),
  message: z.string().trim().min(1).max(2_000),
  offerHumanFollowUp: z.boolean().default(true),
});

export type ConversationTurnRequest = z.infer<typeof ConversationTurnRequestSchema>;

export type BeginTurnResult =
  | { state: "claimed"; channel: z.infer<typeof ChannelSchema>; userSequence: number; agent: AgentRuntimePin }
  | { state: "processing"; channel: z.infer<typeof ChannelSchema>; userSequence: number; agent: AgentRuntimePin }
  | {
      state: "completed";
      channel: z.infer<typeof ChannelSchema>;
      userSequence: number;
      assistantSequence: number;
      assistantMetadata: unknown;
      agent: AgentRuntimePin;
    }
  | { state: "expired" | "closed" | "busy" | "not_found" | "conflict"; channel: z.infer<typeof ChannelSchema> | null };

export type CompleteTurnResult =
  | {
      state: "completed";
      userSequence: number;
      assistantSequence: number;
      assistantMetadata: unknown;
    }
  | { state: "not_found" };

export type ConversationStore = {
  createConversation(input: {
    id: string;
    channel: z.infer<typeof ChannelSchema>;
    sessionTokenHash: string;
    now: Date;
    expiresAt: Date;
    agent: AgentRuntimePin;
    registrationEvent: {
      outboxId: string;
      envelope: EventEnvelope;
    };
    widget?: {
      workspaceId: string;
      nonceHash: string;
      fingerprint: string;
      phoneHash: string;
      rateKeyHash: string | null;
    };
  }): Promise<Conversation & { widgetConversationId?: string }>;
  beginTurn(input: {
    conversationId: string;
    sessionTokenHash: string;
    turnId: string;
    userMessageId: string;
    content: string;
    now: Date;
    staleBefore: Date;
  }): Promise<BeginTurnResult>;
  completeTurn(input: {
    conversationId: string;
    sessionTokenHash: string;
    turnId: string;
    assistantMessageId: string;
    content: string;
    metadata: unknown;
    now: Date;
  }): Promise<CompleteTurnResult>;
  listMessages(input: {
    conversationId: string;
    sessionTokenHash: string;
    afterSequence: number;
    limit: number;
  }): Promise<TranscriptMessage[] | null>;
  closeConversation(input: {
    conversationId: string;
    sessionTokenHash: string;
    now: Date;
  }): Promise<boolean>;
  agentForConversation(input: {
    conversationId: string;
    sessionTokenHash: string;
  }): Promise<AgentRuntimePin | null>;
};


