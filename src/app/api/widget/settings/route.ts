import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { HttpRequestGuardError, readJsonRequest } from "@/lib/http/request-guard";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

const AvatarUrlSchema = z.union([
  z.null(),
  z.string().trim().max(2048).refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }),
]);
const SettingsSchema = z.object({
  botName: z.string().trim().min(1).max(100),
  welcomeMessage: z.string().trim().max(500),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toLowerCase()),
  avatarUrl: AvatarUrlSchema,
}).partial().strict().refine((value) => Object.keys(value).length > 0);

type SettingsRow = {
  widget_bot_name: string;
  widget_welcome_message: string;
  widget_primary_color: string;
  widget_avatar_url: string | null;
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || request.headers.get("sec-fetch-site") === "cross-site") return false;
  ¶»§q«^