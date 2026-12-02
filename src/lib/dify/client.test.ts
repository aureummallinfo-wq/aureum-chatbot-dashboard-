import { describe, expect, it, vi } from "vitest";
import { createDifyClient, DifyClientError } from "@/lib/dify/client";
import type { DifyConfig } from "@/lib/dify/config";

const config: DifyConfig = {
  enabled: true,
  baseUrl: "http://127.0.0.1:3100/v1",
  appApiKey: "server-only-app-key",
  knowledgeApiKey: null,
  datasetId: null,
};

const parameters = {
  opening_statement: "Welcome",
  suggested_questions: [],
  user_input_form: [],
  system_parameters: {},
};

const chatResponse = {
  event: "message",
  task_id: "task-1",
  id: "message-1",
  message_id: "message-1",
  conversation_id: "123e4567-e89b-42d3-a456-426614174001",
  mode: "advanced-chat",
  answer: "Aureum answer",
  metadata: {},
  created_at: 1_796_000_000,
};

describe("Dify private service client", () => {
  it("sends a blocking server-authenticated chat request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(chatResponse), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    const client = createDifyClient({ config, fetchImpl });

    const result = await client.sendChatMessage({
      query: "Tell me about Aureum.",
      user: "visitor:7b3d2a90",
      inputs: { language: "en" },
    });
    const [url, request] = fetchImpl.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(request.body));
    const headers = new Headers(request.headers);

    expect(result.answer).toBe("Aureum answer");
    expect(url).toBe("http://127.0.0.1:3100/v1/chat-messages");
    expect(headers.get("Authorization")).toBe("Bearer server-only-app-key");
    expect(body).toMatchObject({
      query: "Tell me about Aureum.",
      user: "visitor:7b3d2a90",
      response_mode: "blocking",
      auto_generate_name: false,
    });
    expect(String(request.body)).not.toContain("server-only-app-key");
  });

  it("uses app parameters as the readiness probe", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(parameters), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    const times = [100, 127];
    const client = createDifyClient({ config, fetchImpl, now: () => times.shift() ?? 127 });

    await expect(client.status()).resolves.toMatchObject({
      enabled: true,
      configured: true,
      ready: true,
      code: "ready",
      latencyMs: 27,
      httpStatus: 200,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://127.0.0.1:3100/v1/parameters",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
  });

  it("reports disabled state without making a request", async () => {
    const fetchImpl = vi.fn();
    const client = createDifyClient({ config: { ...config, enabled: false }, fetchImpl });

    await expect(client.status()).resolves.toMatchObject({ code: "disabled", ready: false });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    [401, "dify_authentication_failed", false],
    [403, "dify_authentication_failed", false],
    [429, "dify_rate_limited", true],
    [503, "dify_unavailable", true],
  ] as const)("maps HTTP %i to a safe client error", async (status, code, retryable) => {
    const upstreamSecret = "upstream-sensitive-detail";
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "upstream_code", message: upstreamSecret }), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createDifyClient({ config, fetchImpl });

    try {
      await client.getAppParameters();
      throw new Error("Expected request to fail.");
    } catch (error) {
      expect(error).toBeInstanceOf(DifyClientError);
      expect(error).toMatchObject({ code, httpStatus: status, retryable, upstreamCode: "upstream_code" });
      expect(String(error)).not.toContain(upstreamSecret);
      expect(String(error)).not.toContain(config.appApiKey);
    }
  });

  it("rejects malformed successful responses", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ answer: "missing identifiers" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createDifyClient({ config, fetchImpl });

    await expect(client.sendChatMessage({
      query: "Hello",
      user: "visitor:7b3d2a90",
      inputs: {},
    })).rejects.toMatchObject({ code: "dify_invalid_response" });
  });

  it("rejects a successful response body that exceeds the configured byte limit", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ...chatResponse, answer: "x".repeat(2_000) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createDifyClient({ config, fetchImpl, maxResponseBytes: 1_024 });

    await expect(client.sendChatMessage({
      query: "Hello",
      user: "visitor:7b3d2a90",
      inputs: {},
    })).rejects.toMatchObject({
      code: "dify_invalid_response",
      httpStatus: 200,
    });
  });

  it("preserves safe HTTP error mapping when an error body is oversized", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response("x".repeat(2_000), {
        status: 503,
        headers: { "Content-Length": "2000", "Content-Type": "application/json" },
      }),
    );
    const client = createDifyClient({ config, fetchImpl, maxResponseBytes: 1_024 });

    await expect(client.getAppParameters()).rejects.toMatchObject({
      code: "dify_unavailable",
      httpStatus: 503,
      retryable: true,
      upstreamCode: null,
    });
  });

  it("fails fast when the shared engine bulkhead is full and releases capacity afterward", async () => {
    let resolveFirst: ((response: Response) => void) | undefined;
    const fetchImpl = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => {
        resolveFirst = resolve;
      }))
      .mockResolvedValue(new Response(JSON.stringify(parameters), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));
    const client = createDifyClient({ config, fetchImpl, maxConcurrentRequests: 1 });

    const firstRequest = client.getAppParameters();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(client.getAppParameters()).rejects.toMatchObject({
      code: "dify_capacity_exceeded",
      retryable: true,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    resolveFirst?.(new Response(JSON.stringify(parameters), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    await expect(firstRequest).resolves.toEqual(parameters);
    await expect(client.getAppParameters()).resolves.toEqual(parameters);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("aborts and safely maps provider timeouts", async () => {
    const fetchImpl = vi.fn((_input: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const client = createDifyClient({ config, fetchImpl, timeoutMs: 1_000 });

    await expect(client.getAppParameters()).rejects.toMatchObject({
      code: "dify_timeout",
      retryable: true,
    });
  });
});
