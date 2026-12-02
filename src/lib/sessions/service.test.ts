import { describe, expect, it, vi } from "vitest";
import { createAnswerService } from "@/lib/ai/answer-service";
import { CONSENT_VERSION, PLATFORM_CONTRACT_VERSION } from "@/lib/platform/contract";
import {
  SessionExpiredError,
  SessionNotFoundError,
  TurnInProgressError,
  createSessionService,
  hashSessionToken,
} from "@/lib/sessions/service";
import type {
  BeginTurnResult,
  CompleteTurnResult,
  Conversation,
  ConversationStore,
  TranscriptMessage,
} from "@/lib/sessions/contracts";

const ids = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
  "44444444-4444-4444-8444-444444444444",
  "55555555-5555-4555-8555-555555555555",
  "66666666-6666-4666-8666-666666666666",
  "77777777-7777-4777-8777-777777777777",
];

const validRegistration = {
  contractVersion: PLATFORM_CONTRACT_VERSION,
  channel: "website" as const,
  name: "Amina Khan",
  phone: "0300 1234567",
  email: "",
  interest: "residential" as const,
  consent: {
    accepted: true as const,
    version: CONSENT_VERSION,
    acceptedAt: "2026-11-28T09:55:00.000Z",
  },
};

const testAgent = {
  environment: "staging" as const,
  channel: "website" as const,
  agentId: "88888888-8888-4888-8888-888888888888",
  agentSlug: "aureum-website-concierge",
  versionId: "99999999-9999-4999-8999-999999999999",
  version: "aureum-concierge.1",
  checksum: "a".repeat(64),
  generation: 1,
};

class MemoryConversationStore implements ConversationStore {
  conversation: Conversation | null = null;
  registrationEvent: Parameters<ConversationStore["createConversation"]>[0]["registrationEvent"] | null = null;
  tokenHash = "";
  messages: TranscriptMessage[] = [];
  turns = new Map<string, { state: "processing" | "completed"; userSequence: number; assistantSequence?: number; metadata?: unknown }>();

  async createConversation(input: Parameters<ConversationStore["createConversation"]>[0]) {
    this.tokenHash = input.sessionTokenHash;
    this.registrationEvent = input.registrationEvent;
    const conversation: Conversation = {
      id: input.id,
      channel: input.channel,
      status: "active",
      nextSequence: 1,
      createdAt: input.now.toISOString(),
      lastActivityAt: input.now.toISOString(),
      expiresAt: input.expiresAt.toISOString(),
      closedAt: null,
      agent: input.agent,
    };
    this.conversation = conversation;
    return conversation;
  }

  private authorized(conversationId: string, tokenHash: string) {
    return this.conversation?.id === conversationId && this.tokenHash === tokenHash;
  }

  async beginTurn(input: Parameters<ConversationStore["beginTurn"]>[0]): Promise<BeginTurnResult> {
    if (!this.authorized(input.conversationId, input.sessionTokenHash) || !this.conversation) {
      return { state: "not_found", channel: null };
    }
    if (this.conversation.status === "closed") return { state: "closed", channel: this.conversation.channel };
    if (new Date(this.conversation.expiresAt) <= input.now) return { state: "expired", channel: this.conversation.channel };

    const existing = this.turns.get(input.turnId);
    if (existing?.state === "completed") {
      return {
        state: "completed",
        channel: this.conversation.channel,
        userSequence: existing.userSequence,
        assistantSequence: existing.assistantSequence!,
        assistantMetadata: existing.metadata,
        agent: this.conversation.agent,
      };
    }
    if (existing) {
      return { state: "processing", channel: this.conversation.channel, userSequence: existing.userSequence, agent: this.conversation.agent };
    }
    if ([...this.turns.values()].some((turn) => turn.state === "processing")) {
      return { state: "busy", channel: this.conversation.channel };
    }

    const sequence = this.conversation.nextSequence++;
    this.messages.push({
      id: input.userMessageId,
      conversationId: input.conversationId,
      sequence,
      role: "user",
      content: input.content,
      metadata: {},
      createdAt: input.now.toISOString(),
    });
    this.turns.set(input.turnId, { state: "processing", userSequence: sequence });
    return { state: "claimed", channel: this.conversation.channel, userSequence: sequence, agent: this.conversation.agent };
  }

  async completeTurn(input: Parameters<ConversationStore["completeTurn"]>[0]): Promise<CompleteTurnResult> {
    if (!this.authorized(input.conversationId, input.sessionTokenHash) || !this.conversation) return { state: "not_found" };
    const turn = this.turns.get(input.turnId);
    if (!turn) return { state: "not_found" };
    if (turn.state === "completed") {
      return {
        state: "completed",
        userSequence: turn.userSequence,
        assistantSequence: turn.assistantSequence!,
        assistantMetadata: turn.metadata,
      };
    }

    const sequence = this.conversation.nextSequence++;
    this.messages.push({
      id: input.assistantMessageId,
      conversationId: input.conversationId,
      sequence,
      role: "assistant",
      content: input.content,
      metadata: input.metadata as Record<string, unknown>,
      createdAt: input.now.toISOString(),
    });
    this.turns.set(input.turnId, {
      state: "completed",
      userSequence: turn.userSequence,
      assistantSequence: sequence,
      metadata: input.metadata,
    });
    return { state: "completed", userSequence: turn.userSequence, assistantSequence: sequence, assistantMetadata: input.metadata };
  }

  async listMessages(input: Parameters<ConversationStore["listMessages"]>[0]) {
    if (!this.authorized(input.conversationId, input.sessionTokenHash)) return null;
    return this.messages.filter((message) => message.sequence > input.afterSequence).slice(0, input.limit);
  }

  async closeConversation(input: Parameters<ConversationStore["closeConversation"]>[0]) {
    if (!this.authorized(input.conversationId, input.sessionTokenHash) || !this.conversation) return false;
    this.conversation.status = "closed";
    this.conversation.closedAt = input.now.toISOString();
    return true;
  }

  async agentForConversation(input: Parameters<ConversationStore["agentForConversation"]>[0]) {
    if (!this.authorized(input.conversationId, input.sessionTokenHash) || !this.conversation) return null;
    return this.conversation.agent;
  }
}

function setup(clock = { value: new Date("2026-11-28T10:00:00.000Z") }) {
  const store = new MemoryConversationStore();
  let idIndex = 0;
  const answer = vi.fn(
    createAnswerService({
      now: () => clock.value,
      requestId: () => "88888888-8888-4888-8888-888888888888",
    }),
  );
  const sessions = createSessionService({
    store,
    answer,
    now: () => clock.value,
    id: () => ids[idIndex++],
    token: () => "private-session-token",
    agent: testAgent,
  });
  return { store, sessions, answer, clock };
}

describe("Goal 05 durable sessions", () => {
  it("stores only the session-token hash and atomically stages the CRM registration event", async () => {
    const { store, sessions } = setup();
    const result = await sessions.createConversation(validRegistration);
    expect(result.sessionToken).toBe("private-session-token");
    expect(store.tokenHash).toBe(hashSessionToken("private-session-token"));
    expect(store.tokenHash).not.toContain("private-session-token");
    expect(result.conversation.expiresAt).toBe("2026-11-28T10:30:00.000Z");
    expect(result.crmSync).toEqual({
      eventId: "22222222-2222-4222-8222-222222222222",
      status: "pending",
    });
    expect(store.registrationEvent?.envelope.payload).toMatchObject({
      leadState: "new",
      assignmentState: "unassigned",
      departmentRecommendation: "Sales",
      duplicateIdentity: "phone:+923001234567",
      registration: {
        name: "Amina Khan",
        phone: "+923001234567",
        interest: "residential",
      },
    });
  });

  it("writes strictly ordered user and assistant transcript messages", async () => {
    const { store, sessions } = setup();
    const created = await sessions.createConversation(validRegistration);
    const result = await sessions.processTurn({
      conversationId: created.conversation.id,
      sessionToken: created.sessionToken,
      request: { turnId: "99999999-9999-4999-8999-999999999999", message: "What is the studio price?" },
    });

    expect(result.userSequence).toBe(1);
    expect(result.assistantSequence).toBe(2);
    expect(store.messages.map((message) => [message.sequence, message.role])).toEqual([[1, "user"], [2, "assistant"]]);
  });

  it("replays a completed turn without generating or writing again", async () => {
    const { store, sessions, answer } = setup();
    const created = await sessions.createConversation(validRegistration);
    const request = { turnId: "99999999-9999-4999-8999-999999999999", message: "Where is Aureum located?" };

    const first = await sessions.processTurn({ conversationId: created.conversation.id, sessionToken: created.sessionToken, request });
    const second = await sessions.processTurn({ conversationId: created.conversation.id, sessionToken: created.sessionToken, request });

    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(answer).toHaveBeenCalledOnce();
    expect(store.messages).toHaveLength(2);
  });

  it("returns the transcript in sequence order and protects it with the bearer token", async () => {
    const { sessions } = setup();
    const created = await sessions.createConversation(validRegistration);
    await sessions.processTurn({
      conversationId: created.conversation.id,
      sessionToken: created.sessionToken,
      request: { turnId: "99999999-9999-4999-8999-999999999999", message: "What are the office hours?" },
    });

    const transcript = await sessions.transcript({ conversationId: created.conversation.id, sessionToken: created.sessionToken });
    expect(transcript.map((message) => message.sequence)).toEqual([1, 2]);
    await expect(sessions.transcript({ conversationId: created.conversation.id, sessionToken: "wrong-token" })).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it("rejects a second turn while another turn is processing", async () => {
    const { store, sessions } = setup();
    const created = await sessions.createConversation(validRegistration);
    await store.beginTurn({
      conversationId: created.conversation.id,
      sessionTokenHash: hashSessionToken(created.sessionToken),
      turnId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      userMessageId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      content: "First message",
      now: new Date("2026-11-28T10:00:00.000Z"),
      staleBefore: new Date("2026-11-28T09:59:00.000Z"),
    });

    await expect(
      sessions.processTurn({
        conversationId: created.conversation.id,
        sessionToken: created.sessionToken,
        request: { turnId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", message: "Second message" },
      }),
    ).rejects.toBeInstanceOf(TurnInProgressError);
  });

  it("rejects new turns after the idle expiry", async () => {
    const setupResult = setup();
    const created = await setupResult.sessions.createConversation(validRegistration);
    setupResult.clock.value = new Date("2026-11-28T10:31:00.000Z");
    await expect(
      setupResult.sessions.processTurn({
        conversationId: created.conversation.id,
        sessionToken: created.sessionToken,
        request: { turnId: "99999999-9999-4999-8999-999999999999", message: "Hello" },
      }),
    ).rejects.toBeInstanceOf(SessionExpiredError);
  });
});
