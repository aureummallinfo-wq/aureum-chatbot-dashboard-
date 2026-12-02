import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { GET, PUT } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ ensureWidgetTablesOnce: vi.fn() }));

const query = vi.fn();
const settingsRow = {
  widget_bot_name: "Aureum Concierge",
  widget_welcome_message: "Welcome",
  widget_primary_color: "#c8a951",
  widget_avatar_url: null,
};
function updateRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://aureum-chatbot-dashboard.vercel.app/api/widget/settings", {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      "origin": "https://aureum-chatbot-dashboard.vercel.app",
      "host": "aureum-chatbot-dashboard.vercel.app",
      "sec-fetch-site": "same-origin",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({
    userId: "user-1", workspaceId: "workspace-1", role: "member",
  } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
  query.mockImplementation(async (sql: string) => {
    if (sql.includes("chatbot_workspace_members")) re¶»§q«^