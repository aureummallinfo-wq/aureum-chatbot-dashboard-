"use server";

import { redirect } from "next/navigation";
import {
  SignupFormSchema,
  LoginFormSchema,
  type FormState,
} from "@/lib/auth/definitions";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, deleteSession } from "@/lib/auth/session";
import {
  findUserByEmail,
  createUser,
  ensureAuthTables,
  createWorkspace,
  addWorkspaceMember,
  getUserWorkspaceId,
  getCurrentWorkspaceMembership,
} from "@/lib/auth/db";

export async function signup(
  state: FormState,
  formData: FormData,
): Promise<FormState> {
  const validatedFields = SignupFormSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!validatedFields.success) {
    return { errors: validatedFields.error.flatten().fieldErrors };
  }

  const { name, email, password } = validatedFields.data;

  await ensureAuthTables();

  const existingUser = await findUserByEmail(email);
  if (existingUser) {
    return { message: "An account with this email already exists." };
  }

  const passwordHash = await hashPassword(password);
  const workspace = await createWorkspace(`${name}'s Workspace`);
  const user = await createUser(name, email, passwordHash, workspace.id);
  await addWorkspaceMember(user.id, workspace.id, "owner");

  await createSession(user.id, "owner", workspace.id);
  redirect("/");
}

export async function login(
  state: FormState,
  formData: FormData,
): Promise<FormState> {
  const validatedFields = LoginFormSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!validatedFields.success) {
    return { errors: validatedFields.error.flatten().fieldErrors };
  }

  const { email, password } = validatedFields.data;
  const requestedNext = formData.get("next");
  const inviteNext = typeof requestedNext === "string" &&
    /^\/invite\/aui_[A-Za-z0-9_-]{40,80}$/.test(requestedNext)
      ? requestedNext
      : null;

  await ensureAuthTables();

  const user = await findUserByEmail(email);
  if (!user) {
    return { message: "Invalid email or password." };
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return { message: "Invalid email or password." };
  }

  let membership = user.workspace_id
    ? await getCurrentWorkspaceMembership(user.id, user.workspace_id)
    : null;
  if (!membership) {
    const fallbackId = await getUserWorkspaceId(user.id);
    membership = fallbackId
      ? await getCurrentWorkspaceMembership(user.id, fallbackId)
      : null;
  }
  if (!membership) {
    if (!inviteNext) return { message: "No workspace found for this account." };
    // A signed identity can redeem an invitation without granting workspace access.
    await createSession(user.id, "", "");
    return redirect(inviteNext);
  }

  await createSession(user.id, membership.role, membership.workspaceId);
  redirect(inviteNext ?? "/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}
