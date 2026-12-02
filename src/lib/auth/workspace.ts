import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getIdentitySession, getSession } from "./session";
import { getWorkspaceById, type Workspace } from "./db";

export const getWorkspace = cache(async function getWorkspace(): Promise<{
  workspaceId: string;
  userId: string;
  role: string;
  workspace: Workspace;
}> {
  const session = await getSession();
  if (!session) {
    const identity = await getIdentitySession();
    redirect(identity ? "/workspaces" : "/login");
  }

  const workspace = await getWorkspaceById(session.workspaceId);
  if (!workspace) {
    redirect("/workspaces");
  }

  return {
    workspaceId: session.workspaceId,
    userId: session.userId,
    role: session.role,
    workspace,
  };
});
