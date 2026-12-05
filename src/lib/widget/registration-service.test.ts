import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { resolveRuntimeAgent } from "@/lib/agents/runtime";
import { getSqlExecutor } from "@/lib/db/neon";
import { getWorkspaceByPublicKey } from "@/lib/widget/db";
import { createSessionService } from "@/lib/sessions/service";
import {
  parseWidgetRegistration, widgetRegistrationProof, WidgetRegistrationConflictError,
} from "@/lib/widget/lead-registration";
import { registerWidgetLead } from "./registration-service";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/agents/runtime", () => ({ resolveRuntimeAgent: vi.fn() }));
vi.mock("@/lib/widget/db", () => ({ getWorkspaceByPublicKey: vi.fn() }));
vi.mock("@/lib/sessions/neon-store", () => ({ getConversationStore: vi.fn(() => ({})) }));
vi.mock("@/lib/sessions/service", async () => {
  const { createHash } = await import("node:crypto");
  return {
    createSessionService: vi.fn(),
    hashSessionToken: (value: string) => createHash("sha256").update(value).digest("hex"),
  };
});

const workspaceKey = "pk_" + "a".repeat(32);
const workspaceId = "11111111-1111-4111-8111-111111111111";
const widgetId = "22222222-2222-4222-8222-222222222222";
const eventId = "33333333-3333-4333-8333-333333333333";
const nonce = randomBytes(32).toString("base64url");
const originalSecret = process.env.AUTH_SECRET;
const originalOrigins = process.env.CHATBOT_ALLOWED_ORIGINS;
const query = vi.fn();
const agent = {
  environment: "staging",
  channel: "website",
  agentId: "44444444-4444-4444-8444-444444444444",
  agentSlug: "widget-agent",
  versionId: "55555555-5555-4555-8555-555555555555",
  version: "1.0.0",
  checksum: "a".repeat(64),
  generation: 1,
};

const body = {
  workspaceKey, registrationNonce: nonce, name: "Visitor", phone: "03001234567", consent: true,
};

function request() {
  return new Request("https://dashboard.example/api/widget/register", {
    method: "POST", headers: { Origin: "https://aureummall.info", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function stored(secret = "s".repeat(64)) {
  const registration = parseWidgetRegistration(body).registration;
  const proof = widgetRegistrationProof({
    workspaceId, registrationNonce: nonce, registration,
  }, secret);
  return {
    id: widgetId, registration_fingerprint: proof.registrationFingerprint,
    session_token_hash: proof.sessionTokenHash, status: "active",
    expires_at: new Date(Date.now() + 300_000).toISOString(),
    event_id: eventId, crm_status: "pending",
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.AUTH_SECRET = "s".repeat(64);
  process.env.CHATBOT_ALLOWED_ORIGINS = "https://aureummall.info";
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
  vi.mocked(getWorkspaceByPublicKey).mockResolvedValue({
    id: workspaceId,
    widget_allowed_origins: ["https://aureummall.info"],
  } as never);
  vi.mocked(resolveRuntimeAgent).mockResolvedValue(agent as never);
  query.mockResolvedValue([]);
  vi.mocked(createSessionService).mockReturnValue({
    createConversation: vi.fn().mockResolvedValue({
      widgetConversationId: widgetId, sessionToken: "x".repeat(43),
      conversation: { expiresAt: new Date(Date.now() + 300_000).toISOString() },
      crmSync: { eventId, status: "pending" },
    }),
  } as never);
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = originalSecret;
  if (originalOrigins === undefined) delete process.env.CHATBOT_ALLOWED_ORIGINS;
  else process.env.CHATBOT_ALLOWED_ORIGINS = originalOrigins;
});

describe("widget registration bridge", () => {
  it("creates a lead-bound widget session and passes trusted workspace context", async () => {
    const result = await registerWidgetLead(request(), body);
    expect(result?.conversationId).toBe(widgetId);
    const service = vi.mocked(createSessionService).mock.results[0].value;
    const [registration, widget] = vi.mocked(service.createConversation).mock.calls[0];
    expect(registration).toMatchObject({ channel: "website", name: "Visitor", phone: "+923001234567", consent: { accepted: true } });
    expect(widget).toMatchObject({ workspaceId, nonceHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(widget)).not.toContain("03001234567");
  });

  it("resumes an exact nonce retry without a duplicate outbox write", async () => {
    query.mockResolvedValueOnce([stored()]);
    const result = await registerWidgetLead(request(), body);
    expect(result?.conversationId).toBe(widgetId);
    expect(result?.crmSync).toEqual({ eventId, status: "pending" });
    expect(createSessionService).not.toHaveBeenCalled();
    expect(query.mock.calls[0][1]).toEqual([workspaceId, expect.stringMatching(/^[0-9a-f]{64}$/)]);
  });

  it("rejects same nonce with changed details or rotated server secret", async () => {
    query.mockResolvedValueOnce([stored()]);
    await expect(registerWidgetLead(request(), { ...body, name: "Different Visitor" }))
      .rejects.toBeInstanceOf(WidgetRegistrationConflictError);
    query.mockResolvedValueOnce([stored()]);
    process.env.AUTH_SECRET = "t".repeat(64);
    await expect(registerWidgetLead(request(), body)).rejects.toBeInstanceOf(WidgetRegistrationConflictError);
    expect(createSessionService).not.toHaveBeenCalled();
  });

  it("resolves a simultaneous nonce conflict to the committed winner", async () => {
    query.mockResolvedValueOnce([]).mockResolvedValueOnce([stored()]);
    vi.mocked(createSessionService).mockReturnValue({
      createConversation: vi.fn().mockRejectedValue(Object.assign(new Error("unique"), { code: "23505" })),
    } as never);
    const result = await registerWidgetLead(request(), body);
    expect(result?.conversationId).toBe(widgetId);
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("does not resolve an unknown public key to a lead", async () => {
    vi.mocked(getWorkspaceByPublicKey).mockResolvedValueOnce(null as never);
    expect(await registerWidgetLead(request(), body)).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });
});


