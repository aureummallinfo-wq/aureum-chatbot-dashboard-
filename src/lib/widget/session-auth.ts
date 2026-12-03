import "server-only";
import { hashSessionToken } from "@/lib/sessions/service";
import { getSqlExecutor } from "@/lib/db/neon";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const WIDGET_TURN_LIMIT = 40;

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
  workspaceId: string; conversationId: string; sessionToken: string;
}) {
  const rows = await getSqlExecutor().query(
    [
      "WITH refreshed AS (",
      "UPDATE chatbot_conversations canonical",
      "SET last_activity_at = clock_timestamp(), expires_at = clock_timestamp() + interval '30 minutes'",
      "FROM chatbot_widget_conversations widget",
      "WHERE widget.canonical_conversation_id = canonical.id",
      "AND widget.id = $1::uuid AND widget.workspace_id = $2::uuid",
      "AND widget.chat_turn_count < $4",
      "AND (widget.last_turn_claimed_at IS NULL",
      "OR widget.last_turn_claimed_at <= clock_timestamp() - interval '3 seconds')",
      "AND canonical.session_token_hash = $3",
      "AND canonical.status = 'active' AND canonical.expires_at > clock_timestamp()",
      "RETURNING canonical.id",
      "), claimed AS (",
      "UPDATE chatbot_widget_conversations widget",
      "SET chat_turn_count = chat_turn_count + 1, updated_at = clock_timestamp(),",
      "last_turn_claimed_at = clock_timestamp()",
      "FROM refreshed WHERE widget.canonical_conversation_id = refreshed.id",
      "AND widget.id = $1::uuid AND widget.workspace_id = $2::uuid",
      "AND widget.chat_turn_count < $4",
      "AND (widget.last_turn_claimed_at IS NULL",
      "OR widget.last_turn_claimed_at <= clock_timestamp() - interval '3 seconds')",
      "RETURNING widget.id",
      ") SELECT id FROM claimed",
    ].join(" "),
    [input.conversationId, input.workspaceId, hashSessionToken(input.sessionToken), WIDGET_TURN_LIMIT],
  );
  return rows.length === 1;
}
