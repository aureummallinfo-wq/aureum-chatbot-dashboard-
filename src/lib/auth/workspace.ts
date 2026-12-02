import "server-only";
import { cache } from "react";
import { getSession } from "./session";
import { getWorkspaceById, type Workspace } from "./db";

export const getWorkspace = cache(async function getWorkspace(): Promise<{
  workspaceId: string;
  userId: string;
  role: string;
  workspace: Workspace;
}> {
  const session = await getSession();
  if (!session) {
    throw new Error("Not authenticated");
  }

  const workspace = await getWorkspaceById(session.workspaceId);
  if (!workspace) {
    throw new Error("Workspace not found");
  }

  return {
    workspaceId: session.workspaceId,
    userId: session.userId,
    role: session.role,
    workspace,
  };
});
