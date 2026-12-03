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

async function fixture(register, { storage = new Map(), resume, chat, clock } = {}) {
  const names = [
    ".aw-bubble", ".aw-panel", ".aw-close", ".aw-intake", ".aw-lead-form",
    ".aw-form-error", ".aw-config-error", ".aw-retry", ".aw-start",
    "#aw-lead-name", "#aw-lead-phone", "#aw-lead-email", ".aw-consent-input",
    ".aw-messages", ".aw-input-area", ".aw-input", ".aw-send",
    ".aw-bot-name", ".aw-status", ".aw-avatar-image", ".aw-intro-title", ".aw-intro-message",
    ".aw-language-select", ".aw-language-label", ".aw-name-label", ".aw-phone-label",
    ".aw-email-label", ".aw-optional", ".aw-consent-copy", ".aw-start-label", ".aw-ai-note",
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
  const timers = [];
  const schedule = vi.fn((callback, delay) => { timers.push({ callback, delay }); return timers.length; });
  runInNewContext(script, { document, window: { crypto: webcrypto, sessionStorage, setTimeout: schedule }, fetch, console, Uint8Array, btoa, TextDecoder, decodeURIComponent, Date: clock ? { now: () => clock.now } : Date });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { elements, fetch, storage, timers };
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
    const clock = { now: 1000 };
    const { elements, fetch, timers } = await fixture(async () => ({
      ok: true, json: async () => ({ conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43) }),
    }), { chat: async () => ({
      ok: false, status: 429, headers: { get: () => "3" },
      json: async () => ({ error: { code: "cooldown", message: "Wait" } }),
    }), clock });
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
    expect(elements[".aw-language-select"].disabled).toBe(true);
    elements[".aw-language-select"].value = "ur";
    elements[".aw-language-select"].listeners.get("change")();
    expect(elements[".aw-language-select"].value).toBe("en");
    expect(elements[".aw-messages"].children.some((item) => item.textContent === "My next question")).toBe(false);
    expect(elements[".aw-messages"].children.at(-1).textContent).toMatch(/wait 3 seconds/i);
    expect(fetch.mock.calls.filter(([url]) => url.endsWith("/api/widget/chat"))).toHaveLength(1);
    expect(timers).toHaveLength(1);
    timers[0].callback(); // A timer may run before the deadline due to clock drift.
    expect(timers).toHaveLength(2);
    expect(elements[".aw-language-select"].disabled).toBe(true);
    clock.now = 4000;
    timers[1].callback();
    expect(elements[".aw-status"].textContent).toMatch(/ask/i);
    expect(elements[".aw-language-select"].disabled).toBe(false);
    expect(elements[".aw-send"].disabled).toBe(false);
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
    expect(elements[".aw-language-select"].disabled).toBe(true);
    const restart = elements[".aw-messages"].children.at(-1).children.at(-1);
    expect(restart.textContent).toBe("Start another chat");
    restart.listeners.get("click")();
    expect(elements[".aw-lead-form"].classList.contains("aw-hidden")).toBe(false);
    expect(elements[".aw-consent-input"].checked).toBe(false);
    expect(elements[".aw-language-select"].disabled).toBe(false);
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
  it("switches to Urdu before consent without losing typed details, then sends the strict locale", async () => {
    const { elements, fetch, storage } = await fixture(async () => ({
      ok: true, json: async () => ({
        conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43),
      }),
    }));
    elements["#aw-lead-name"].value = "Visitor Name";
    elements["#aw-lead-phone"].value = "03001234567";
    elements[".aw-language-select"].value = "ur";
    elements[".aw-language-select"].listeners.get("change")();
    expect(elements[".aw-panel"].dir).toBe("rtl");
    expect(elements[".aw-panel"].lang).toBe("ur");
    expect(elements[".aw-consent-copy"].textContent).toMatch(/اسی گفتگو/);
    expect(elements["#aw-lead-name"].value).toBe("Visitor Name");
    expect(elements["#aw-lead-phone"].value).toBe("03001234567");
    expect(elements[".aw-consent-input"].checked).toBe(false);
    expect(storage.get("aureum-widget-language:https://chat.example:" + key)).toBe("ur");

    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    expect(fetch.mock.calls.some(([url]) => url.endsWith("/api/widget/register"))).toBe(false);
    expect(elements[".aw-form-error"].textContent).toMatch(/اجازت/);
    elements[".aw-consent-input"].checked = true;
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    expect(elements[".aw-messages"].children[0].textContent).toMatch(/خوش آمدید/);
    elements[".aw-input"].value = "قیمت کیا ہے؟";
    elements[".aw-send"].listeners.get("click")();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const chat = fetch.mock.calls.find(([url]) => url.endsWith("/api/widget/chat"));
    expect(JSON.parse(chat[1].body)).toMatchObject({ locale: "ur", message: "قیمت کیا ہے؟" });
  });

  it("keeps only a non-PII Roman Urdu preference beside the opaque session and restores it", async () => {
    const conversationId = "00000000-0000-4000-8000-000000000012";
    const sessionToken = "A".repeat(43);
    const first = await fixture(async () => ({
      ok: true, json: async () => ({ conversationId, sessionToken }),
    }));
    first.elements[".aw-language-select"].value = "ur-Latn";
    first.elements[".aw-language-select"].listeners.get("change")();
    expect(first.elements[".aw-panel"].dir).toBe("ltr");
    expect(first.elements[".aw-panel"].lang).toBe("ur-Latn");
    first.elements["#aw-lead-name"].value = "Visitor Name";
    first.elements["#aw-lead-phone"].value = "03001234567";
    first.elements[".aw-consent-input"].checked = true;
    first.elements[".aw-language-select"].value = "ur";
    first.elements[".aw-language-select"].listeners.get("change")();
    expect(first.elements[".aw-consent-input"].checked).toBe(true);
    first.elements[".aw-language-select"].value = "ur-Latn";
    first.elements[".aw-language-select"].listeners.get("change")();
    expect(first.elements[".aw-consent-input"].checked).toBe(true);
    await first.elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    expect([...first.storage.values()].sort()).toEqual([
      "ur-Latn", JSON.stringify({ conversationId, sessionToken }),
    ].sort());
    expect(JSON.stringify([...first.storage.values()])).not.toMatch(/Visitor Name|0300|razamand|consent/);

    const second = await fixture(() => { throw new Error("Must not register"); }, {
      storage: first.storage,
      resume: async () => ({ ok: true, status: 200, json: async () => ({
        conversationId, messages: [],
      }) }),
    });
    expect(second.elements[".aw-language-select"].value).toBe("ur-Latn");
    expect(second.elements[".aw-panel"].dir).toBe("ltr");
    expect(second.elements[".aw-consent-copy"].textContent).toMatch(/isi guftagu/);
    expect(second.elements[".aw-messages"].children[0].textContent).toMatch(/khush aamdeed/i);
    expect(second.fetch.mock.calls.some(([url]) => url.endsWith("/api/widget/register"))).toBe(false);
  });

  it("rejects an unsupported saved language and defers switching during an in-flight reply", async () => {
    const storage = new Map([["aureum-widget-language:https://chat.example:" + key, "ar"]]);
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    const { elements } = await fixture(async () => ({
      ok: true, json: async () => ({
        conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43),
      }),
    }), { storage, chat: () => pending });
    expect(elements[".aw-language-select"].value).toBe("en");
    expect(elements[".aw-panel"].dir).toBe("ltr");
    elements["#aw-lead-name"].value = "Visitor Name";
    elements["#aw-lead-phone"].value = "03001234567";
    elements[".aw-consent-input"].checked = true;
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    elements[".aw-input"].value = "Hello";
    elements[".aw-send"].listeners.get("click")();
    expect(elements[".aw-language-select"].disabled).toBe(true);
    elements[".aw-language-select"].value = "ur";
    elements[".aw-language-select"].listeners.get("change")();
    expect(elements[".aw-language-select"].value).toBe("en");
    release({ ok: false, status: 502 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(elements[".aw-language-select"].disabled).toBe(false);
    expect(elements[".aw-panel"].dir).toBe("ltr");
  });

  it("localizes the capped-chat recovery action and asks for fresh consent", async () => {
    const { elements } = await fixture(async () => ({
      ok: true, json: async () => ({
        conversationId: "00000000-0000-4000-8000-000000000012", sessionToken: "A".repeat(43),
      }),
    }), { chat: async () => ({
      ok: false, status: 429, headers: { get: () => null },
      json: async () => ({ error: { code: "turn_limit" } }),
    }) });
    elements[".aw-language-select"].value = "ur";
    elements[".aw-language-select"].listeners.get("change")();
    elements["#aw-lead-name"].value = "Visitor Name";
    elements["#aw-lead-phone"].value = "03001234567";
    elements[".aw-consent-input"].checked = true;
    await elements[".aw-lead-form"].listeners.get("submit")({ preventDefault() {} });
    elements[".aw-input"].value = "اگلا سوال";
    elements[".aw-send"].listeners.get("click")();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(elements[".aw-status"].textContent).toMatch(/حد پوری/);
    const notice = elements[".aw-messages"].children.at(-1);
    expect(notice.textContent).toMatch(/اس گفتگو/);
    const restart = notice.children.at(-1);
    expect(restart.textContent).toMatch(/نئی چیٹ/);
    restart.listeners.get("click")();
    expect(elements[".aw-consent-input"].checked).toBe(false);
    expect(elements[".aw-panel"].dir).toBe("rtl");
    expect(elements[".aw-form-error"].textContent).toMatch(/نئی گفتگو/);
  });

});
