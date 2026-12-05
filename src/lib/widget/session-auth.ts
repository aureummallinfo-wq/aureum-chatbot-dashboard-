import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { hashSessionToken } from "@/lib/sessions/service";
import { getSqlExecutor } from "@/lib/db/neon";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const WIDGET_TURN_LIMIT = 40;
export type WidgetTurnAdmission = "claimed" | "replay" | "conflict" | "cooldown" | "limit" | "invalid";

export function widgetTurnFingerprint(message: string, offerHumanFollowUp = true) {
  return createHash("sha256")
    .update(JSON.stringify({ message, offerHumanFollowUp }), "utf8")
    .digest("hex");
}

export function widgetBearer(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization);
  return match?.[1] ?? null;
}

export async function verifiedWidgetSession(input: {
  workspaceKey: string; conversationId: string; sessionToken: string;
}) {
  if (!TOKEN_PATTERN.test(input.sessionToken)) return null;
  const rows = await getSqlExecutor().query(
    [
      "SELECT widget.id, widget.workspace_id, widget.canonical_conversation_id, widget.chat_turn_count, canonical.expires_at",
      "FROM chatbot_widget_conversations widget",
      "JOIN chatbot_workspaces workspace ON workspace.id = widget.workspace_id",
      "JOIN chatbot_conversations canonical ON canonical.id = widget.canonical_conversation_id",
      "WHERE widget.id = $1::uuid AND workspace.public_key = $2",
      "AND canonical.session_token_hash = $3",
      "AND canonical.status = 'active' AND canonical.expires_at > clock_timestamp()",
      "LIMIT 1",
    ].join(" "),
    [input.conversationId, input.workspaceKey, hashSessionToken(input.sessionToken)],
  ) as Array<{ id: string; workspace_id: string; canonical_conversation_id: string; chat_turn_count: number; expires_at: string | Date }>;
  return rows[0] ?? null;
}

export async function claimWidgetTurn(input: {
  workspaceId: string;
  conversationId: string;
  sessionToken: string;
  turnId: string;
  requestFingerprint: string;
}): Promise<WidgetTurnAdmission> {
  const rows = await getSqlExecutor().query(
    [
      "WITH locked AS (",
      "SELECT widget.id, widget.chat_turn_count, widget.last_turn_claimed_at",
      "FROM chatbot_widget_conversations widget",
      "JOIN chatbot_conversations canonical ON canonical.id = widget.canonical_conversation_id",
      "WHERE widget.id = $1::uuid AND widget.workspace_id = $2::uuid",
      "AND canonical.session_token_hash = $3",
      "AND canonical.status = 'active' AND canonical.expires_at > clock_timestamp()",
      "FOR UPDATE OF widget",
      "), existing AS (",
      "SELECT admission.request_fingerprint",
      "FROM chatbot_widget_turn_admissions admission",
      "JOIN locked ON locked.id = admission.widget_conversation_id",
      "WHERE admission.turn_id = $4::uuid",
      "), admitted AS (",
      "INSERT INTO chatbot_widget_turn_admissions",
      "(widget_conversation_id, turn_id, request_fingerprint, claimed_at)",
      "SELECT locked.id, $4::uuid, $5, clock_timestamp() FROM locked",
      "WHERE NOT EXISTS (SELECT 1 FROM existing)",
      "AND locked.chat_turn_count < $6",
      "AND (locked.last_turn_claimed_at IS NULL",
      "OR locked.last_turn_claimed_at <= clock_timestamp() - interval '3 seconds')",
      "ON CONFLICT (widget_conversation_id, turn_id) DO NOTHING",
      "RETURNING widget_conversation_id",
      "), claimed AS (",
      "UPDATE chatbot_widget_conversations widget",
      "SET chat_turn_count = chat_turn_count + 1, updated_at = clock_timestamp(),",
      "last_turn_claimed_at = clock_timestamp()",
      "FROM admitted WHERE widget.id = admitted.widget_conversation_id",
      "RETURNING widget.id",
      ") SELECT CASE",
      "WHEN EXISTS (SELECT 1 FROM existing WHERE request_fingerprint <> $5) THEN 'conflict'",
      "WHEN EXISTS (SELECT 1 FROM existing) THEN 'replay'",
      "WHEN EXISTS (SELECT 1 FROM claimed) THEN 'claimed'",
      "WHEN COALESCE((SELECT chat_turn_count FROM locked), 0) >= $6 THEN 'limit'",
      "WHEN EXISTS (SELECT 1 FROM locked) THEN 'cooldown'",
      "ELSE 'invalid' END AS admission_state",
    ].join(" "),
    [
      input.conversationId,
      input.workspaceId,
      hashSessionToken(input.sessionToken),
      input.turnId,
      input.requestFingerprint,
      WIDGET_TURN_LIMIT,
    ],
  );
  return z.enum(["claimed", "replay", "conflict", "cooldown", "limit", "invalid"])
    .parse((rows[0] as { admission_state?: unknown } | undefined)?.admission_state);
}


