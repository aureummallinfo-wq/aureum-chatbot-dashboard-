import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { CONSENT_VERSION, PLATFORM_CONTRACT_VERSION, normalizePhone } from "@/lib/platform/contract";
import { getConversationStore } from "@/lib/sessions/neon-store";
import { createSessionService } from "@/lib/sessions/service";
import { createWhatsAppAdapter, parseWhatsAppInboundMessages } from "@/lib/channels/whatsapp";
import {
  bindChannelConversation,
  channelSessionToken,
  claimChannelMessage,
  findChannelConversation,
  resolveChannelWorkspace,
} from "@/lib/channels/neon";
import { createWidgetAnswerService } from "@/lib/widget/widget-answer-service";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function getAdapter() {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!phoneNumberId || !accessToken || !verifyToken || !appSecret) return null;
  return createWhatsAppAdapter({ phoneNumberId, accessToken, verifyToken, appSecret });
}

function externalMessageUuid(messageId: string) {
  const bytes = createHash("sha256").update(`whatsapp:${messageId}`, "utf8").digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const localWhatsAppAgent = {
  environment: "production" as const,
  channel: "whatsapp" as const,
  agentId: null,
  agentSlug: "aureum-whatsapp-concierge",
  versionId: null,
  version: "whatsapp.local.1",
  checksum: "0".repeat(64),
  generation: 1,
};

export async function GET(request: Request) {
  const adapter = getAdapter();
  if (!adapter) return new NextResponse("WhatsApp webhook is not configured", { status: 503 });
  const url = new URL(request.url);
  const challenge = url.searchParams.get("hub.challenge");
  if (challenge && await adapter.verifyWebhook(request)) return new NextResponse(challenge, { status: 200 });
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const adapter = getAdapter();
  if (!adapter) return NextResponse.json({ error: "WhatsApp webhook is not configured" }, { status: 503 });
  if (!(await adapter.verifyWebhook(request))) return NextResponse.json({ error: "Invalid webhook signature" }, { status: 403 });

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const expectedPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const inboundMessages = parseWhatsAppInboundMessages(payload).filter((message) => (
    message.metadata.phoneNumberId === expectedPhoneNumberId
  ));

  for (const inbound of inboundMessages) {
    const externalMessageId = String(inbound.metadata.messageId ?? "");
    if (!externalMessageId) continue;

    const workspace = await resolveChannelWorkspace("whatsapp", expectedPhoneNumberId ?? "");
    if (!workspace) {
      console.error("whatsapp_workspace_not_configured");
      continue;
    }

    const existingBinding = await findChannelConversation(workspace.id, "whatsapp", inbound.externalConversationId);
    let canonicalConversationId = existingBinding?.canonical_conversation_id ?? "";
    const sessionToken = channelSessionToken("whatsapp", workspace.id, inbound.externalConversationId);

    const sessions = createSessionService({
      store: getConversationStore(),
      answer: createWidgetAnswerService(workspace),
      token: () => sessionToken,
      agent: localWhatsAppAgent,
    });

    if (!canonicalConversationId) {
      const phone = normalizePhone(`+${inbound.externalUserId}`);
      const created = await sessions.createConversation({
        contractVersion: PLATFORM_CONTRACT_VERSION,
        channel: "whatsapp",
        name: `WhatsApp ${inbound.externalUserId}`,
        phone,
        email: "",
        interest: "general",
        consent: {
          accepted: true,
          version: CONSENT_VERSION,
          acceptedAt: inbound.timestamp.toISOString(),
        },
      });
      const binding = await bindChannelConversation({
        workspaceId: workspace.id,
        channel: "whatsapp",
        externalConversationId: inbound.externalConversationId,
        canonicalConversationId: created.conversation.id,
        sessionToken,
      });
      if (!binding) continue;
      canonicalConversationId = binding.canonical_conversation_id;
    }

    const admitted = await claimChannelMessage({
      workspaceId: workspace.id,
      channel: "whatsapp",
      externalMessageId,
      canonicalConversationId,
    });
    if (!admitted) continue;

    const result = await sessions.processTurn({
      conversationId: canonicalConversationId,
      sessionToken,
      request: {
        turnId: externalMessageUuid(externalMessageId),
        message: inbound.text,
        offerHumanFollowUp: true,
      },
    });

    await adapter.sendMessage({
      channel: "whatsapp",
      externalConversationId: inbound.externalConversationId,
      externalUserId: inbound.externalUserId,
      text: result.answer.reply.message,
      metadata: { externalMessageId },
    });
  }

  return NextResponse.json({ received: true });
}

