import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crmDeliveryClientFromEnvironment } from "@/lib/crm/delivery";
import { getCrmOutboxStore } from "@/lib/crm/neon-store";
import { createCrmOutboxWorker } from "@/lib/crm/worker";
import { GET } from "./route";

vi.mock("@/lib/crm/delivery", () => ({ crmDeliveryClientFromEnvironment: vi.fn() }));
vi.mock("@/lib/crm/neon-store", () => ({ getCrmOutboxStore: vi.fn() }));
vi.mock("@/lib/crm/worker", () => ({ createCrmOutboxWorker: vi.fn() }));
vi.mock("@/lib/operations/observer", () => ({
  withOperationalEvent: ({ handler }: { handler: () => Promise<Response> }) => handler(),
}));

const request = (token = "test-cron-secret") =>
  new Request("https://dashboard.example.com/api/internal/crm-outbox/drain", {
    headers: { authorization: `Bearer ${token}` },
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  vi.stubEnv("CHATBOT_CRM_DELIVERY_ENABLED", undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("CRM outbox drain", () => {
  it("rejects an invalid secret before checking delivery", async () => {
    vi.stubEnv("CHATBOT_CRM_DELIVERY_ENABLED", "true");

    const response = await GET(request("wrong-secret"));

    expect(response.status).toBe(401);
    expect(getCrmOutboxStore).not.toHaveBeenCalled();
    expect(crmDeliveryClientFromEnvironment).not.toHaveBeenCalled();
    expect(createCrmOutboxWorker).not.toHaveBeenCalled();
  });

  it.each([undefined, "false"])("does not deliver when the flag is %s", async (flag) => {
    vi.stubEnv("CHATBOT_CRM_DELIVERY_ENABLED", flag);

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      error: { code: "crm_delivery_disabled", message: "CRM synchronization is not enabled." },
    });
    expect(getCrmOutboxStore).not.toHaveBeenCalled();
    expect(crmDeliveryClientFromEnvironment).not.toHaveBeenCalled();
    expect(createCrmOutboxWorker).not.toHaveBeenCalled();
  });

  it("drains only after authorization and explicit activation", async () => {
    vi.stubEnv("CHATBOT_CRM_DELIVERY_ENABLED", "true");
    vi.mocked(getCrmOutboxStore).mockReturnValue({} as never);
    vi.mocked(crmDeliveryClientFromEnvironment).mockReturnValue({} as never);
    const drain = vi.fn().mockResolvedValue({ claimed: 1, delivered: 1 });
    vi.mocked(createCrmOutboxWorker).mockReturnValue(drain as never);

    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ claimed: 1, delivered: 1 });
    expect(createCrmOutboxWorker).toHaveBeenCalledOnce();
    expect(drain).toHaveBeenCalledOnce();
  });
});
