import "server-only";
import { getSqlExecutor } from "@/lib/db/neon";

type ActivityAction =
  | "team.invitation.issued"
  | "team.invitation.revoked"
  | "team.invitation.accepted"
  | "team.member.role_changed"
  | "team.member.removed"
  | "workspace.renamed"
  | "profile.updated"
  | "widget.settings.updated"
  | "widget.prompt.updated"
  | "knowledge.document.ready"
  | "knowledge.document.deleted"
  | "api_key.created"
  | "api_key.rotated"
  | "api_key.revoked"
  | "workspace.settings.updated"
  | "workspace.logo.updated";

type ResourceType =
  | "invitation"
  | "member"
  | "workspace"
  | "profile"
  | "widget"
  | "knowledge_document"
  | "workspace_token";

export async function logActivity(input: {
  workspaceId: string;
  actorUserId: string;
  action: ActivityAction;
  resourceType: ResourceType;
  resourceId: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const db = getSqlExecutor();
    await db.query(
      `INSERT INTO chatbot_workspace_activity (workspace_id, actor_user_id, action, resource_type, resource_id, details)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        input.workspaceId,
        input.actorUserId,
        input.action,
        input.resourceType,
        input.resourceId,
        JSON.stringify(input.details ?? {}),
      ],
    );
  } catch (err) {
    console.error("activity_log_failed", { action: input.action, error: err instanceof Error ? err.message : "unknown" });
  }
}

