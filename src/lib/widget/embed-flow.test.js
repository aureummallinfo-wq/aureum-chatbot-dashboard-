import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const script = readFileSync(new URL("../../../public/widget.js", import.meta.url), "utf8");
const key = "pk_" + "a".repeat(24);

function fakeElement() {
  const classes = new Set();
  return {
    listeners: new Map(),
    children: [],
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
      contains(name) { return classes.has(name); },
    },
    style: { setProperty() {} },
    value: "",
    checked: false,
    disabled: false,
    innerHTML: "",
    textContent: "",
    validity: { valid: true },
    addEventListener(name, listener) { this.listeners.set(name, listener); },
    appendChild(child) { child.parentNode = this; this.children.push(child); },
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((item) => item !== this);
        this.parentNode = null;
      }
    },
    attachShadow() { return { appendChild() {} }; },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
    focus() { this.focused = true; },
    querySelector() { return null; },
  };
}

async function fixture(register, { storage = new Map(), resume, chat } = {}) {
  const names = [
    ".aw-bubble", ".aw-panel", ".aw-close", ".aw-intake", ".aw-lead-form",
    ".aw-form-error", ".aw-config-error", ".aw-retry", ".aw-start",
    "#aw-lead-name", "#aw-lead-phone", "#aw-lead-email", ".aw-consent-input",
    ".aw-messages", ".aw-input-area", ".aw-input", ".aw-send",
    ".aw-bot-name", ".aw-status", ".aw-avatar-image", ".aw-intro-title", ".aw-intro-message",
  ];
  const elements = Object.fromEntries(names.map((name) => [name, fakeElement()]));
  elements[".aw-panel"].classList.add("aw-hidden");
  elements[".aw-bubble"].classList.add("aw-hidden");
  elements[".aw-messages"].classList.add("aw-hidden");
  elements[".aw-input-area"].classList.add("aw-hidden");
  elements[".aw-form-error"].classList.add("aw-hidden");
  elements[".aw-config-error"].classList.add("aw-hidden");
  elements[".aw-start"].innerHTML = "Start chat";
  elements[".aw-config-error"].querySelector = () => fakeElement();
  const wrapper = fakeElement();
  wrapper.querySelector = (selector) => elements[selector] ?? null;
  let divCount = 0;
  const document = {
    currentScript: { getAttribute: () => "https://chat.example/widget.js?key=" + key },
    getElementById: () => null,
    createElement(name) {
      if (name === "div" && ++divCount === 2) return wrapper;
      return fakeElement();
    },
    body: { appendChild() {} },
    addEventListener() {},
  };
  const fetch = vi.fn(async (url, init) => {
    if (url.includes("/api/widget/config")) {
      return { ok: true, json: async () => ({ botName: "Aureum Concierge", welcomeMessage: "How can I help?", primaryColor: "#1A1A2E" }) };
    }
    if (url.includes("/api/widget/session?")) {
      if (!resume) throw new Error("Unexpected session request");
      return resume(url, init);
    }
    if (url.endsWith("/api/widget/register")) return register(url, init);
    if (url.endsWith("/api/widget/chat")) {
      if (chat) return chat(url, init);
      return { ok: true, status: 200, body: { getReader: () => ({
        read: async () => ({ done: true }), releaseLock() {}, cancel: async () => {},
      }) } };
    }
    throw new Error("Unexpected request: " + url);
  });
  const sessionStorage = {
    getItem: (name) => storage.get(name) ?? null,
    setItem: (name, value) => storage.set(name, value),
    removeItem: (name) => storage.delete(name),
  };
  runInNewContext(script, { document, window: { crypto: webcrypto, sessionStorage, setTimeout: vi.fn() }, fetch, console, Uint8Array, btoa, TextDecoder, decodeURIComponent });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { elements, fetch, storage };
}

describe("embedded widget lead gate", () => {
  it("requires name, phone, and consent before using bearer-authenticated chat", async () => {
    const { elements, fetch } = await fixture(async () => ({
      ok: true,
      json: async () => ({ conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43), crmSync: { status: "pending" } }),
    }));
    const form = elements[".aw-lead-form"];
    const name = elements["#aw-lead-name"];
    const phone = elements["#aw-lead-phone"];
    const consent = elements[".aw-consent-input"];
    expect(elements[".aw-input-area"].classList.contains("aw-hidden")).toBe(true);
    expect(elements[".aw-start"].disabled).toBe(false);

    name.value = "Aureum Visitor";
    phone.value = "03001234567";
    await form.listeners.get("submit")({ preventDefault() {} });
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/api/widget/register"))).toHaveLength(0);
    expect(elements[".aw-form-error"].textContent).toMatch(/agree/i);

    consent.checked = true;
    await form.listeners.get("submit")({ preventDefault() {} });
    const registration = fetch.mock.calls.find(([url]) => url.endsWith("/api/widget/register"));
    const request = JSON.parse(registration[1].body);
    expect(request).toMatchObject({ workspaceKey: key, name: "Aureum Visitor", phone: "03001234567", consent: true });
    expect(request.registrationNonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(elements[".aw-input-area"].classList.contains("aw-hidden")).toBe(false);

    elements[".aw-input"].value = "Hello";
    elements[".aw-send"].listeners.get("click")();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const chat = fetch.mock.calls.find(([url]) => url.endsWith("/api/widget/chat"));
    expect(chat[1].headers.Authorization).toBe("Bearer " + "A".repeat(43));
    expect(JSON.parse(chat[1].body)).not.toHaveProperty("visitorId");
  });

  it("restores a validated same-tab chat without retaining visitor details", async () => {
    const conversationId = "00000000-0000-4000-8000-000000000012";
    const sessionToken = "A".repeat(43);
    const first = await fixture(async () => ({
      ok: true, json: async () => ({ conversationId, sessionToken }),
    }));
    first.elements["#aw-lead-name"].value = "Aureum Visitor";
    first.elements["#aw-lead-phone"].value = "03001234567";
    first.elements[".aw-consent-input"].checked = true;
    await first.elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    const saved = [...first.storage.values()].map((value) => JSON.parse(value));
    expect(saved).toEqual([{ conversationId, sessionToken }]);
    expect(JSON.stringify(saved)).not.toMatch(/Visitor|0300|consent|registrationNonce/);

    const second = await fixture(() => { throw new Error("Must not register again"); }, {
      storage: first.storage,
      resume: async (url, init) => {
        expect(url).toContain("workspaceKey=" + key);
        expect(init.headers.Authorization).toBe("Bearer " + sessionToken);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            conversationId,
            expiresAt: "2026-12-04T00:00:00.000Z",
            remainingTurns: 39,
            messages: [
              { role: "user", content: "Hello", createdAt: "2026-12-03T00:00:00.000Z" },
              { role: "assistant", content: "Welcome", createdAt: "2026-12-03T00:00:01.000Z" },
            ],
          }),
        };
      },
    });
    expect(second.elements[".aw-input-area"].classList.contains("aw-hidden")).toBe(false);
    expect(second.elements[".aw-messages"].children.map((item) => item.textContent)).toEqual(["Hello", "Welcome"]);
    expect(second.fetch.mock.calls.some(([url]) => url.endsWith("/api/widget/register"))).toBe(false);
  });

  it("keeps a saved session on temporary restore failure and retries it", async () => {
    const conversationId = "00000000-0000-4000-8000-000000000012";
    const sessionToken = "A".repeat(43);
    const storage = new Map([[
      "aureum-widget-session:https://chat.example:" + key,
      JSON.stringify({ conversationId, sessionToken }),
    ]]);
    let attempts = 0;
    const { elements, fetch } = await fixture(() => { throw new Error("Must not register"); }, {
      storage,
      resume: async () => {
        attempts++;
        if (attempts === 1) return { status: 503, ok: false };
        return { status: 200, ok: true, json: async () => ({ conversationId, messages: [] }) };
      },
    });
    expect(elements[".aw-input-area"].classList.contains("aw-hidden")).toBe(true);
    expect(elements[".aw-start"].disabled).toBe(true);
    expect(storage.size).toBe(1);
    elements[".aw-retry"].listeners.get("click")();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(attempts).toBe(2);
    expect(elements[".aw-input-area"].classList.contains("aw-hidden")).toBe(false);
    expect(fetch.mock.calls.some(([url]) => url.endsWith("/api/widget/register"))).toBe(false);
  });

  it("clears an expired session and reopens the pre-chat form", async () => {
    const conversationId = "00000000-0000-4000-8000-000000000012";
    const sessionToken = "A".repeat(43);
    const storage = new Map([[
      "aureum-widget-session:https://chat.example:" + key,
      JSON.stringify({ conversationId, sessionToken }),
    ]]);
    const { elements } = await fixture(() => { throw new Error("No registration yet"); }, {
      storage,
      resume: async () => ({ status: 401, ok: false }),
    });
    expect(storage.size).toBe(0);
    expect(elements[".aw-lead-form"].classList.contains("aw-hidden")).toBe(false);
    expect(elements[".aw-start"].disabled).toBe(false);
    expect(elements[".aw-input-area"].classList.contains("aw-hidden")).toBe(true);
  });

  it("keeps the unsent draft and explains a short chat cooldown", async () => {
    const { elements, fetch } = await fixture(async () => ({
      ok: true, json: async () => ({ conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43) }),
    }), { chat: async () => ({
      ok: false, status: 429, headers: { get: () => "3" },
      json: async () => ({ error: { code: "cooldown", message: "Wait" } }),
    }) });
    elements["#aw-lead-name"].value = "Aureum Visitor";
    elements["#aw-lead-phone"].value = "03001234567";
    elements[".aw-consent-input"].checked = true;
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    elements[".aw-input"].value = "My next question";
    elements[".aw-send"].listeners.get("click")();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(elements[".aw-input"].value).toBe("My next question");
    expect(elements[".aw-status"].textContent).toMatch(/wait/i);
    expect(elements[".aw-send"].disabled).toBe(true);
    expect(elements[".aw-messages"].children.some((item) => item.textContent === "My next question")).toBe(false);
    expect(elements[".aw-messages"].children.at(-1).textContent).toMatch(/wait 3 seconds/i);
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/api/widget/chat"))).toHaveLength(1);
  });

  it("preserves a capped chat draft and offers a new consented conversation", async () => {
    const { elements, storage } = await fixture(async () => ({
      ok: true, json: async () => ({ conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43) }),
    }), { chat: async () => ({
      ok: false, status: 429, headers: { get: () => null },
      json: async () => ({ error: { code: "turn_limit", message: "Limit reached" } }),
    }) });
    elements["#aw-lead-name"].value = "Aureum Visitor";
    elements["#aw-lead-phone"].value = "03001234567";
    elements[".aw-consent-input"].checked = true;
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    elements[".aw-input"].value = "Keep this draft";
    elements[".aw-send"].listeners.get("click")();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(elements[".aw-input"].value).toBe("Keep this draft");
    expect(elements[".aw-status"].textContent).toMatch(/limit/i);
    expect(elements[".aw-send"].disabled).toBe(true);
    const restart = elements[".aw-messages"].children.at(-1).children.at(-1);
    expect(restart.textContent).toBe("Start another chat");
    restart.listeners.get("click")();
    expect(elements[".aw-lead-form"].classList.contains("aw-hidden")).toBe(false);
    expect(elements[".aw-consent-input"].checked).toBe(false);
    expect(storage.size).toBe(0);
    expect(elements[".aw-input"].value).toBe("Keep this draft");
  });

  it("reuses one nonce when a registration request is retried", async () => {
    let attempts = 0;
    const { elements, fetch } = await fixture(async () => {
      attempts++;
      if (attempts === 1) throw new Error("Network unavailable");
      return { ok: true, json: async () => ({ conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43) }) };
    });
    elements["#aw-lead-name"].value = "Aureum Visitor";
    elements["#aw-lead-phone"].value = "+923001234567";
    elements[".aw-consent-input"].checked = true;
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    const requests = fetch.mock.calls.filter(([url]) => url.endsWith("/api/widget/register")).map(([, init]) => JSON.parse(init.body));
    expect(requests).toHaveLength(2);
    expect(requests[0].registrationNonce).toBe(requests[1].registrationNonce);
    expect(elements[".aw-messages"].classList.contains("aw-hidden")).toBe(false);
  });
});


