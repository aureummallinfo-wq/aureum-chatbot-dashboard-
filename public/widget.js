(function () {
  "use strict";

  // Extract config from script tag
  var script = document.currentScript;
  if (!script) return;
  var src = script.getAttribute("src") || "";
  var keyMatch = src.match(/[?&]key=([^&]+)/);
  if (!keyMatch) {
    console.error("[Aureum] Missing 'key' parameter in widget script URL.");
    return;
  }
  var PUBLIC_KEY = decodeURIComponent(keyMatch[1]);
  var BASE_URL = src.replace(/\/widget\.js.*$/, "");

  // Visitor ID (persisted in localStorage)
  var VISITOR_ID = (function () {
    var key = "aureum_vid";
    try {
      var stored = localStorage.getItem(key);
      if (stored) return stored;
    } catch (_) {}
    var id = "v_" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { localStorage.setItem(key, id); } catch (_) {}
    return id;
  })();

  // State
  var config = null;
  var conversationId = null;
  var isOpen = false;
  var isLoading = false;

  // Create container + shadow DOM
  var container = document.createElement("div");
  container.id = "aureum-widget-container";
  var shadow = container.attachShadow({ mode: "closed" });
  document.body.appendChild(container);

  // Styles
  var style = document.createElement("style");
  style.textContent = getStyles();
  shadow.appendChild(style);

  // Widget HTML
  var wrapper = document.createElement("div");
  wrapper.className = "aw-wrapper";
  wrapper.innerHTML =
    '<button class="aw-bubble" aria-label="Open chat">' +
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4V5Z"/><path d="M8 9h8M8 12h5"/></svg>' +
    "</button>" +
    '<div class="aw-panel aw-hidden">' +
      '<div class="aw-header">' +
        '<div class="aw-header-info">' +
          '<div class="aw-avatar">A</div>' +
          '<div><div class="aw-bot-name">Assistant</div><div class="aw-status">Online</div></div>' +
        "</div>" +
        '<button class="aw-close" aria-label="Close chat">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
        "</button>" +
      "</div>" +
      '<div class="aw-messages"></div>' +
      '<div class="aw-input-area">' +
        '<textarea class="aw-input" placeholder="Type a message..." rows="1"></textarea>' +
        '<button class="aw-send" aria-label="Send message" disabled>' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/></svg>' +
        "</button>" +
      "</div>" +
    "</div>";
  shadow.appendChild(wrapper);

  // DOM refs
  var bubble = wrapper.querySelector(".aw-bubble");
  var panel = wrapper.querySelector(".aw-panel");
  var closeBtn = wrapper.querySelector(".aw-close");
  var messagesEl = wrapper.querySelector(".aw-messages");
  var inputEl = wrapper.querySelector(".aw-input");
  var sendBtn = wrapper.querySelector(".aw-send");
  var botNameEl = wrapper.querySelector(".aw-bot-name");
  var avatarEl = wrapper.querySelector(".aw-avatar");

  // Events
  bubble.addEventListener("click", togglePanel);
  closeBtn.addEventListener("click", togglePanel);
  sendBtn.addEventListener("click", sendMessage);
  inputEl.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  inputEl.addEventListener("input", function () {
    sendBtn.disabled = !inputEl.value.trim();
    inputEl.style.height = "auto";
    inputEl.style.height = Math.min(inputEl.scrollHeight, 100) + "px";
  });

  // Fetch config
  fetchConfig();

  function fetchConfig() {
    fetch(BASE_URL + "/api/widget/config?key=" + encodeURIComponent(PUBLIC_KEY))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.error) return;
        config = data;
        botNameEl.textContent = data.botName || "Assistant";
        avatarEl.textContent = (data.botName || "A").charAt(0).toUpperCase();
        if (data.primaryColor) {
          wrapper.style.setProperty("--aw-primary", data.primaryColor);
          wrapper.style.setProperty("--aw-primary-hover", adjustColor(data.primaryColor, -15));
        }
      })
      .catch(function () {});
  }

  function togglePanel() {
    isOpen = !isOpen;
    panel.classList.toggle("aw-hidden", !isOpen);
    bubble.classList.toggle("aw-hidden", isOpen);
    if (isOpen) {
      inputEl.focus();
      if (messagesEl.children.length === 0 && config && config.welcomeMessage) {
        addMessage("assistant", config.welcomeMessage);
      }
    }
  }

  function addMessage(role, text) {
    var div = document.createElement("div");
    div.className = "aw-msg aw-msg-" + role;
    div.textContent = text;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  function sendMessage() {
    var text = inputEl.value.trim();
    if (!text || isLoading || !config) return;

    addMessage("user", text);
    inputEl.value = "";
    inputEl.style.height = "auto";
    sendBtn.disabled = true;
    isLoading = true;

    var assistantDiv = document.createElement("div");
    assistantDiv.className = "aw-msg aw-msg-assistant aw-msg-streaming";
    assistantDiv.textContent = "";
    messagesEl.appendChild(assistantDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    // SSE streaming via fetch
    fetch(BASE_URL + "/api/widget/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        conversationId: conversationId,
        workspaceKey: PUBLIC_KEY,
        visitorId: VISITOR_ID,
      }),
    })
      .then(function (response) {
        if (!response.ok || !response.body) {
          throw new Error("Stream failed");
        }
        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var buffer = "";

        function read() {
          reader.read().then(function (result) {
            if (result.done) {
              finish();
              return;
            }
            buffer += decoder.decode(result.value, { stream: true });
            var lines = buffer.split("\n");
            buffer = lines.pop() || "";

            for (var i = 0; i < lines.length; i++) {
              var line = lines[i].trim();
              if (!line.startsWith("data: ")) continue;
              try {
                var data = JSON.parse(line.slice(6));
                if (data.type === "meta" && data.conversationId) {
                  conversationId = data.conversationId;
                } else if (data.type === "token") {
                  assistantDiv.textContent += data.token;
                  messagesEl.scrollTop = messagesEl.scrollHeight;
                } else if (data.type === "done") {
                  finish();
                  return;
                }
              } catch (_) {}
            }
            read();
          }).catch(function () { finish(); });
        }
        read();
      })
      .catch(function () {
        assistantDiv.textContent = "Sorry, something went wrong. Please try again.";
        finish();
      });

    function finish() {
      assistantDiv.classList.remove("aw-msg-streaming");
      isLoading = false;
      sendBtn.disabled = !inputEl.value.trim();
    }
  }

  function adjustColor(hex, amount) {
    hex = hex.replace("#", "");
    var r = Math.max(0, Math.min(255, parseInt(hex.slice(0, 2), 16) + amount));
    var g = Math.max(0, Math.min(255, parseInt(hex.slice(2, 4), 16) + amount));
    var b = Math.max(0, Math.min(255, parseInt(hex.slice(4, 6), 16) + amount));
    return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  function getStyles() {
    return [
      ":host { all: initial; }",
      ".aw-wrapper { --aw-primary: #6366f1; --aw-primary-hover: #4f46e5; --aw-bg: #ffffff; --aw-bg-msg: #f3f4f6; --aw-text: #111827; --aw-text-muted: #6b7280; --aw-border: #e5e7eb; --aw-shadow: 0 20px 60px rgba(0,0,0,0.15); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 14px; line-height: 1.5; position: fixed; bottom: 20px; right: 20px; z-index: 2147483647; }",
      ".aw-hidden { display: none !important; }",

      // Bubble
      ".aw-bubble { width: 56px; height: 56px; border-radius: 50%; background: var(--aw-primary); color: #fff; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 16px rgba(0,0,0,0.2); transition: transform 0.2s, background 0.2s; }",
      ".aw-bubble:hover { background: var(--aw-primary-hover); transform: scale(1.05); }",

      // Panel
      ".aw-panel { width: 380px; max-width: calc(100vw - 40px); height: 560px; max-height: calc(100vh - 100px); background: var(--aw-bg); border-radius: 16px; box-shadow: var(--aw-shadow); display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--aw-border); animation: aw-slide-up 0.25s ease-out; }",
      "@keyframes aw-slide-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }",

      // Header
      ".aw-header { display: flex; align-items: center; justify-content: space-between; padding: 16px; background: var(--aw-primary); color: #fff; flex-shrink: 0; }",
      ".aw-header-info { display: flex; align-items: center; gap: 10px; }",
      ".aw-avatar { width: 36px; height: 36px; border-radius: 50%; background: rgba(255,255,255,0.2); display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 15px; flex-shrink: 0; }",
      ".aw-bot-name { font-weight: 600; font-size: 15px; }",
      ".aw-status { font-size: 12px; opacity: 0.85; }",
      ".aw-close { background: none; border: none; color: #fff; cursor: pointer; padding: 4px; border-radius: 6px; display: flex; align-items: center; justify-content: center; opacity: 0.8; }",
      ".aw-close:hover { opacity: 1; background: rgba(255,255,255,0.15); }",

      // Messages
      ".aw-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 8px; }",
      ".aw-messages::-webkit-scrollbar { width: 4px; }",
      ".aw-messages::-webkit-scrollbar-thumb { background: #d1d5db; border-radius: 2px; }",
      ".aw-msg { max-width: 85%; padding: 10px 14px; border-radius: 14px; word-wrap: break-word; white-space: pre-wrap; }",
      ".aw-msg-user { align-self: flex-end; background: var(--aw-primary); color: #fff; border-bottom-right-radius: 4px; }",
      ".aw-msg-assistant { align-self: flex-start; background: var(--aw-bg-msg); color: var(--aw-text); border-bottom-left-radius: 4px; }",
      ".aw-msg-streaming { min-height: 20px; }",
      ".aw-msg-streaming:empty::after { content: ''; display: inline-block; width: 6px; height: 6px; background: var(--aw-text-muted); border-radius: 50%; animation: aw-dots 1s infinite; }",
      "@keyframes aw-dots { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }",

      // Input
      ".aw-input-area { display: flex; align-items: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--aw-border); flex-shrink: 0; }",
      ".aw-input { flex: 1; border: 1px solid var(--aw-border); border-radius: 10px; padding: 8px 12px; font-size: 14px; font-family: inherit; resize: none; outline: none; max-height: 100px; line-height: 1.4; color: var(--aw-text); background: var(--aw-bg); }",
      ".aw-input:focus { border-color: var(--aw-primary); box-shadow: 0 0 0 2px rgba(99,102,241,0.15); }",
      ".aw-input::placeholder { color: var(--aw-text-muted); }",
      ".aw-send { width: 36px; height: 36px; border-radius: 10px; background: var(--aw-primary); color: #fff; border: none; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: opacity 0.15s; }",
      ".aw-send:disabled { opacity: 0.4; cursor: default; }",
      ".aw-send:not(:disabled):hover { background: var(--aw-primary-hover); }",

      // Mobile
      "@media (max-width: 480px) { .aw-panel { width: calc(100vw - 20px); height: calc(100vh - 80px); bottom: 0; right: 0; border-radius: 16px 16px 0 0; } .aw-wrapper { bottom: 10px; right: 10px; } }",
    ].join("\n");
  }
})();
