import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { AgentRuntimePinSchema, type AgentRuntimePin } from "@/lib/agents/contracts";
import { AnswerEnvelopeSchema, type AnswerEnvelope } from "@/lib/ai/answer-service";
import {
  ASSIGNMENT_STATES,
  EventEnvelopeSchema,
  PLATFORM_CONTRACT_VERSION,
  departmentForInterest,
  registrationIdentity,
} from "@/lib/platform/contract";
import {
  ConversationSchema,
  ConversationTurnRequestSchema,
  CreateConversationRequestSchema,
  SESSION_IDLE_TIMEOUT_MINUTES,
  SESSION_CONTRACT_VERSION,
  TURN_CLAIM_TIMEOUT_SECONDS,
  TranscriptMessageSchema,
  type ConversationStore,
} from "@/lib/sessions/contracts";

export class SessionNotFoundError extends Error {}
export class SessionExpiredError extends Error {}
export class SessionClosedError extends Error {}
export class TurnInProgressError extends Error {}
export class TurnIdempotencyConflictError extends Error {}

const LOCAL_UNVERSIONED_AGENT = AgentRuntimePinSchema.parse({
  environment: "staging",
  channel: "website",
  agentId: "00000000-0000-4000-8000-000000000013",
  agentSlug: "local-unversioned-agent",
  versionId: "00000000-0000-4000-8000-000000000014",
  version: "local.unversioned",
  checksum: "0".repeat(64),
  generation: 1,
});

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createSessionService(options: {
  store: ConversationStore;
  answer: (request: unknown) => Promise<AnswerEnvelope>;
  now?: () => Date;
  id?: () => string;
  token?: () => string;
  agent?: AgentRuntimePin;
}) {
  const now = options.now ?? (() => new Date());
  const id = options.id ?? randomUUID;
  const token = options.token ?? (() => randomBytes(32).toString("base64url"));

  return {
    async createConversation(rawRequest: unknown, widget?: {
      workspaceId: string;
      nonceHash: string;
      fingerprint: string;
      phoneHash: string;
      rateKeyHash: string | null;
    }) {
      const request = CreateConversationRequestSchema.parse(rawRequest);
      const createdAt = now();
      const expiresAt = new Date(createdAt.getTime() + SESSION_IDLE_TIMEOUT_MINUTES * 60_000);
      const sessionToken = token();
      const conversationId = id();
      const eventId = id();
      const eventEnvelope = EventEnvelopeSchema.parse({
        contractVersion: PLATFORM_CONTRACT_VERSION,
        eventId,
        eventType: "lead.registered",
        occurredAt: createdAt.toISOString(),
        correlationId: conversationId,
        conversationId,
        channel: request.channel,
        sequence: 1,
        idempotencyKey: `${request.channel}:lead:${conversationId}`,
        payload: {
          agent: options.agent ?? LOCAL_UNVERSIONED_AGENT,
          leadState: "new",
          assignmentState: ASSIGNMENT_STATES[0],
          departmentRecommendation: departmentForInterest(request.interest),
          duplicateIdentity: registrationIdentity(request),
          ...(widget ? { chatbotWorkspaceId: widget.workspaceId, registrationSource: "website_widget" } : {}),
          registration: {
            name: request.name,
            phone: request.phone,
            email: request.email,
            interest: request.interest,
            consent: request.consent,
          },
        },
      });
      const conversation = await options.store.createConversation({
        id: conversationId,
        channel: request.channel,
        sessionTokenHash: hashSessionToken(sessionToken),
        now: createdAt,
        expiresAt,
        agent: options.agent ?? LOCAL_UNVERSIONED_AGENT,
        registrationEvent: {
          outboxId: id(),
          envelope: eventEnvelope,
        },
        widget,
      });

      return {
        sessionContractVersion: SESSION_CONTRACT_VERSION,
        conversation: ConversationSchema.parse(conversation),
        sessionToken,
        crmSync: { eventId, status: "pending" as const },
        ...(widget ? { widgetConversationId: conversation.widgetConversationId } : {}),
      };
    },

    async processTurn(input: {
      conversationId: string;
      sessionToken: string;
      request: unknown;
    }) {
      const conversationId = z.uuid().parse(input.conversationId);
      const request = ConversationTurnRequestSchema.parse(input.request);
      const startedAt = now();
      const sessionTokenHash = hashSessionToken(input.sessionToken);
      const begin = await options.store.beginTurn({
        conversationId,
        sessionTokenHash,
        turnId: request.turnId,
        userMessageId: id(),
        content: request.message,
        now: startedAt,
        staleBefore: new Date(startedAt.getTime() - TURN_CLAIM_TIMEOUT_SECONDS * 1_000),
      });

      if (begin.state === "not_found") throw new SessionNotFoundError();
      if (begin.state === "expired") throw new SessionExpiredError();
      if (begin.state === "closed") throw new SessionClosedError();
      if (begin.state === "conflict") throw new TurnIdempotencyConflictError();
      if (begin.state === "processing" || begin.state === "busy") throw new TurnInProgressError();

      if (begin.state === "completed") {
        return {
          sessionContractVersion: SESSION_CONTRACT_VERSION,
          conversationId,
          turnId: request.turnId,
          userSequence: begin.userSequence,
          assistantSequence: begin.assistantSequence,
          answer: AnswerEnvelopeSchema.parse(begin.assistantMetadata),
          agent: begin.agent,
          replayed: true,
        };
      }
      if (begin.state !== "claimed") throw new TurnInProgressError();

      const answer = await options.answer({
        message: request.message,
        channel: begin.channel,
        offerHumanFollowUp: request.offerHumanFollowUp,
      });
      const completed = await options.store.completeTurn({
        conversationId,
        sessionTokenHash,
        turnId: request.turnId,
        assistantMessageId: id(),
        content: answer.reply.message,
        metadata: { ...answer, agent: begin.agent },
        now: now(),
      });

      if (completed.state === "not_found") throw new SessionNotFoundError();

      return {
        sessionContractVersion: SESSION_CONTRACT_VERSION,
        conversationId,
        turnId: request.turnId,
        userSequence: completed.userSequence,
        assistantSequence: completed.assistantSequence,
        answer: AnswerEnvelopeSchema.parse(completed.assistantMetadata),
        agent: begin.agent,
        replayed: false,
      };
    },

    async transcript(input: {
      conversationId: string;
      sessionToken: string;
      afterSequence?: number;
      limit?: number;
    }) {
      const conversationId = z.uuid().parse(input.conversationId);
      const afterSequence = z.number().int().nonnegative().parse(input.afterSequence ?? 0);
      const limit = z.number().int().min(1).max(100).parse(input.limit ?? 50);
      const messages = await options.store.listMessages({
        conversationId,
        sessionTokenHash: hashSessionToken(input.sessionToken),
        afterSequence,
        limit,
      });
      if (!messages) throw new SessionNotFoundError();
      return messages.map((message) => TranscriptMessageSchema.parse(message));
    },

    async close(input: { conversationId: string; sessionToken: string }) {
      const closed = await options.store.closeConversation({
        conversationId: z.uuid().parse(input.conversationId),
        sessionTokenHash: hashSessionToken(input.sessionToken),
        now: now(),
      });
      if (!closed) throw new SessionNotFoundError();
      return { closed: true as const };
    },

    async agentPin(input: { conversationId: string; sessionToken: string }) {
      const pin = await options.store.agentForConversation({
        conversationId: z.uuid().parse(input.conversationId),
        sessionTokenHash: hashSessionToken(input.sessionToken),
      });
      if (!pin) throw new SessionNotFoundError();
      return pin;
    },
  };
}


