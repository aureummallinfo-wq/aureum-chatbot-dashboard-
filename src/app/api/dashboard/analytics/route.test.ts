import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession } from "@/lib/auth/session";
import { getSqlExecutor } from "@/lib/db/neon";
import { GET } from "./route";

vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn() }));
vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));

const query = vi.fn();
const request = () => new Request("https://dashboard.test/api/dashboard/analytics");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSession).mockResolvedValue({ workspaceId: "ws-1", userId: "user-1", role: "owner" } as never);
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  query.mockImplementation((sql: string) => {
    if (sql.includes("chatbot_workspace_members")) return Promise.resolve([{ role: "owner" }]);
    if (sql.includes("chatbot_messages")) return Promise.resolve([{ total: 4, user_messages: 2, assistant_messages: 2 }]);
    if (sql.includes("chatbot_knowledge_documents")) return Promise.resolve([{ documents: 2, chunks: 5 }]);
    if (sql.includes("chatbot_workspace_activity")) return Promise.resolve([{ action: "team.member.invited", count: 1 }]);
    return Promise.resolve([{ total: 2, last_7d: 1, last_30d: 2, active: 1 }]);
  });
});

describe("GET dashboard analytics", () => {
  it("returns workspace-scoped live metrics", async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toMatchObject({
      conversations: { total: 2, last_7d: 1, last_30d: 2, active: 1 },
      messages: { total: 4, user_messages: 2, assistant_messages: 2 },
      knowledge: { documents: 2, chunks: 5 },
      recentActivity: [{ action: "team.member.invited", count: 1 }],
      avgTurnsPerConversation: 1,
    });
    expect(query).toHaveBeenCalledWith(expect.stringContaining("workspace_id = $1"), ["ws-1"]);
  });

  it("requires a workspace session before querying", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(undefined);
    const response = await GET(request());
    expect(response.status).toBe(401);
    expect(query).not.toHaveBeenCalled();
  });

  it("rejects users who are not workspace members", async () => {
    query.mockImplementationOnce(() => Promise.resolve([]));
    const response = await GET(request());
    expect(response.status).toBe(403);
  });
});
