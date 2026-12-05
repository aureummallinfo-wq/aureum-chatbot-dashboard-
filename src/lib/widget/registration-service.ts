import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";
import { resolveRuntimeAgent } from "@/lib/agents/runtime";
import { getWorkspaceByPublicKey } from "@/lib/widget/db";
import { createSessionService } from "@/lib/sessions/service";
import { getConversationStore } from "@/lib/sessions/neon-store";
import {
  parseWidgetRegistration, widgetRegistrationProof,
  WidgetRegistrationConflictError,
} from "@/lib/widget/lead-registration";
import { assertWidgetWorkspaceOrigin } from "@/lib/widget/lead-cors";

type ExistingRegistration = {
  id: string;
  registration_fingerprint: string;
  session_token_hash: string;
  status: string;
  expires_at: string | Date;
  event_id: string;
  crm_status: "pending" | "processing" | "succeeded" | "dead";
};

async function existingRegistration(workspaceId: string, nonceHash: string) {
  const rows = await getSqlExecutor().query(
    [
      "SELECT widget.id, widget.registration_fingerprint, canonical.session_token_hash,",
      "canonical.status, canonical.expires_at, outbox.event_id, outbox.status AS crm_status",
      "FROM chatbot_widget_conversations widget",
      "JOIN chatbot_conversations canonical ON canonical.id = widget.canonical_conversation_id",
      "JOIN chatbot_crm_outbox outbox ON outbox.aggregate_id = canonical.id",
      "AND outbox.event_type = 'lead.registered'",
      "WHERE widget.workspace_id = $1 AND widget.registration_nonce_hash = $2 LIMIT 1",
    ].join(" "),
    [workspaceId, nonceHash],
  ) as ExistingRegistration[];
  return rows[0] ?? null;
}

function resumed(row: ExistingRegistration, proof: ReturnType<typeof widgetRegistrationProof>) {
  if (row.registration_fingerprint !== proof.registrationFingerprint ||
      row.session_token_hash !== proof.sessionTokenHash ||
      row.status !== "active" || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new WidgetRegistrationConflictError();
  }
  return {
    conversationId: row.id,
    sessionToken: proof.sessionToken,
    expiresAt: new Date(row.expires_at).toISOString(),
    crmSync: { eventId: row.event_id, status: row.crm_status },
  };
}

function clientRateKey(request: Request) {
  // Vercel adds this header at the trusted edge. A missing edge identity still
  // receives the workspace-wide and per-phone database admission limits.
  const value = request.headers.get("x-vercel-forwarded-for");
  return value && value.length <= 128 ? value.split(",")[0].trim() : null;
}

export async function registerWidgetLead(request: Request, raw: unknown) {
  const { input, registration } = parseWidgetRegistration(raw);
  const workspace = await getWorkspaceByPublicKey(input.workspaceKey);
  if (!workspace) return null;
  assertWidgetWorkspaceOrigin(request, workspace.widget_allowed_origins);
  const proof = widgetRegistrationProof({
    workspaceId: workspace.id,
    registrationNonce: input.registrationNonce,
    registration,
    rateKey: clientRateKey(request),
  });
  const existing = await existingRegistration(workspace.id, proof.nonceHash);
  if (existing) return resumed(existing, proof);

  const agent = await resolveRuntimeAgent("website");
  const sessions = createSessionService({
    store: getConversationStore(),
    answer: async () => { throw new Error("Widget registration does not generate an answer."); },
    token: () => proof.sessionToken,
    agent,
  });
  try {
    const result = await sessions.createConversation(registration, {
      workspaceId: workspace.id,
      nonceHash: proof.nonceHash,
      fingerprint: proof.registrationFingerprint,
      phoneHash: proof.phoneHash,
      rateKeyHash: proof.rateKeyHash,
    });
    if (!result.widgetConversationId) throw new Error("Widget registration was not linked.");
    return {
      conversationId: result.widgetConversationId,
      sessionToken: result.sessionToken,
      expiresAt: result.conversation.expiresAt,
      crmSync: result.crmSync,
    };
  } catch (cause) {
    // A concurrent request may win the nonce uniqueness race. Its whole
    // conversation/outbox/widget statement commits; the losing one rolls back.
    const winner = await existingRegistration(workspace.id, proof.nonceHash);
    if (winner) return resumed(winner, proof);
    throw cause;
  }
}


