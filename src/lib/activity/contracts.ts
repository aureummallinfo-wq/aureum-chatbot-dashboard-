export const activityActions = [
  "team.invitation.issued",
  "team.invitation.revoked",
  "team.invitation.accepted",
  "team.member.role_changed",
  "team.member.removed",
  "workspace.renamed",
  "profile.updated",
  "widget.settings.updated",
  "widget.prompt.updated",
  "knowledge.document.ready",
  "knowledge.document.submitted",
  "knowledge.document.published",
  "knowledge.document.rejected",
  "knowledge.document.withdrawn",
  "knowledge.document.deleted",
  "api_key.created",
  "api_key.rotated",
  "api_key.revoked",
] as const;

export const activityResources = [
  "invitation", "member", "workspace", "profile", "widget", "knowledge_document", "workspace_token",
] as const;

export type ActivityAction = (typeof activityActions)[number];
export type ActivityResource = (typeof activityResources)[number];

export type ActivityDetails = {
  fromRole?: "owner" | "admin" | "member";
  toRole?: "owner" | "admin" | "member";
  changedFields?: Array<
    "name" | "botName" | "welcomeMessage" | "primaryColor" | "avatarUrl" | "systemPrompt"
  >;
  submittedFields?: Array<"botName" | "welcomeMessage" | "primaryColor" | "avatarUrl">;
};

export type ActivityEvent = {
  id: string;
  action: ActivityAction;
  resourceType: ActivityResource;
  resourceId: string | null;
  actor: { id: string; name: string };
  details: ActivityDetails;
  occurredAt: string;
};

export type ActivityList = {
  events: ActivityEvent[];
  nextCursor: string | null;
  filters: { actors: Array<{ id: string; name: string }> };
};
