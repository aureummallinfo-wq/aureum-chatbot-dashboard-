"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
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
  setUserWorkspace,
  getUserWorkspaceId,
} from "@/lib/auth/db";
import { rateLimit } from "@/lib/http/rate-limit";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
}

export async function signup(
  state: FormState,
  formData: FormData,
): Promise<FormState> {
  const ip = await clientIp();
  const { allowed } = rateLimit(`signup:${ip}`, 5);
  if (!allowed) return { message: "Too many attempts. Please try again later." };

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

  await createSession(user.id, user.role, workspace.id);
  redirect("/");
}

export async function login(
  state: FormState,
  formData: FormData,
): Promise<FormState> {
  const ip = await clientIp();
  const { allowed } = rateLimit(`login:${ip}`, 10);
  if (!allowed) return { message: "Too many attempts. Please try again later." };

  const validatedFields = LoginFormSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!validatedFields.success) {
    return { errors: validatedFields.error.flatten().fieldErrors };
  }

  const { email, password } = validatedFields.data;

  await ensureAuthTables();

  const user = await findUserByEmail(email);
  if (!user) {
    return { message: "Invalid email or password." };
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return { message: "Invalid email or password." };
  }

  const workspaceId = user.workspace_id ?? (await getUserWorkspaceId(user.id));
  if (!workspaceId) {
    return { message: "No workspace found for this account." };
  }

  await createSession(user.id, user.role, workspaceId);
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/login");
}

