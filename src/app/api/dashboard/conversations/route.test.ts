import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { ensureWidgetTablesOnce } from "@/lib/widget/db";
import { GET as list } from "./route";
import { GET as detail } from "./[id]/route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ ensureWidgetTablesOnce: vi.fn() }));

const workspaceId = "135b067e-d616-4fc0-a818-784e331fb394";
const conversationId = "aa00c164-82b0-4dda-9909-470638b932bb";
const query = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ workspaceId, userId: "user-1" } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  vi.mocked(ensureWidgetTablesOnce).mockResolvedValue();
});

describe("dashboard conversation CRM delivery", () => {
  it("reads a workspace-scoped lead delivery state without contact details", async () => {
    query
      .mockResolvedValueOnce([{
        id: conversationId, visitor_id: "visitor-1", created_at: "2026-12-03T00:00:00.000Z",
        updated_at: "2026-12-03T00:00:00.000Z", message_count: 2,
        last_message: "Hello", last_message_role: "assistant", first_user_message: "Hi",
        crm_sync_status: "dead", crm_sync_attempts: 8, crm_last_error_code: "crm_http_503",
      }])
      .mockResolvedValueOnce([{ count: 1 }])
      .mockResolvedValueOnce([{
        total: 2, active_24h: 1, messages: 2, visitor_last: 0,
        crm_pending: 0, crm_processing: 0, crm_succeeded: 1, crm_dead: 1,
      }]);

    const response = await list(new Request("https://dashboard.example.com/api/dashboard/conversations?crmStatus=dead"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body.summary.crm).toEqual({ pending: 0, processing: 0, succeeded: 1, dead: 1 });
    expect(body.conversations[0]).toMatchObject({ crm_sync_status: "dead", crm_sync_attempts: 8 });
    expect(JSON.stringify(body)).not.toContain("phone");
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0][1]).toEqual([workspaceId, "dead", 40, 0]);
    expect(query.mock.calls[0][0]).toContain("aggregate_id = c.canonical_conversation_id");
    expect(query.mock.calls[0][0]).toContain("END) = $2");
    expect(query.mock.calls[1][1]).toEqual([workspaceId, "dead"]);
    expect(query.mock.calls[2][1]).toEqual([workspaceId]);
  });

  it("reads detail only inside the active workspace and distinguishes legacy chats", async () => {
    query
      .mockResolvedValueOnce([{
        id: conversationId, visitor_id: "visitor-1",
        created_at: "2026-12-03T00:00:00.000Z", updated_at: "2026-12-03T00:00:00.000Z",
        crm_sync_status: "unregistered", crm_sync_attempts: 0, crm_last_error_code: null,
      }])
      .mockResolvedValueOnce([{ id: "message-1", role: "user", content: "Hi", created_at: "2026-12-03T00:00:00.000Z" }]);
    const response = await detail(new Request("https://dashboard.example.com/api/dashboard/conversations/" + conversationId), { params: Promise.resolve({ id: conversationId }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.conversation.crm_sync_status).toBe("unregistered");
    expect(body.messages).toHaveLength(1);
    expect(query.mock.calls[0][0]).toContain("c.workspace_id = $2");
    expect(query.mock.calls[0][1]).toEqual([conversationId, workspaceId]);
    expect(query.mock.calls[0][0]).not.toContain("registration.name");
  });

  it("denies signed-out access and fails closed without the bridge migration", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    expect((await list(new Request("https://dashboard.example.com/api/dashboard/conversations"))).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
    query.mockRejectedValueOnce(new Error("relation chatbot_widget_conversations does not exist"));
    const response = await detail(new Request("https://dashboard.example.com/api/dashboard/conversations/" + conversationId), { params: Promise.resolve({ id: conversationId }) });
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("chatbot_widget_conversations");
  });
});
