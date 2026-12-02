(function () {
  "use strict";

  // Extract config from script tag
  var script = document.currentScript;
  if (!script || document.getElementById("aureum-widget-container")) return;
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
      if (stored && /^v_[A-Za-z0-9_-]{1,126}$/.test(stored)) return stored;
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
    '<button class="aw-bubble" aria-label="Open Aureum chat" aria-expanded="false" aria-controls="aureum-chat-panel">' +
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4V5Z"/><path d="M8 9h8M8 12h5"/></svg>' +
    "</button>" +
    '<div id="aureum-chat-panel" class="aw-panel aw-hidden" role="dialog" aria-label="Aureum chat" aria-modal="false">' +
      '<div class="aw-header">' +
        '<div class="aw-header-info">' +
          '<div class="aw-avatar">A</div>' +
          '<div><div class="aw-bot-name">Assistant</div><div class="aw-status">Connecting...</div></div>' +
        "</div>" +
        '<button class="aw-close" aria-label="Close Aureum chat">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
        "</button>" +
      "</div>" +
      '<div class="aw-messages" role="log" aria-live="polite" aria-relevant="additions text"></div>' +
      '<div class="aw-input-area">' +
        '<textarea class="aw-input" placeholder="Ask about Aureum..." aria-label="Message Aureum concierge" rows="1"></textarea>' +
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
  var statusEl = wrapper.querySelector(".aw-status");
  var avatarEl = wrapper.querySelector(".aw-avatar");
  inputEl.disabled = true;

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
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && isOpen) togglePanel();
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
        if (data.error) throw new Error("Configuration unavailable");
        config = data;
        botNameEl.textContent = data.botName || "Aureum concierge";
        statusEl.textContent = "Ask about Aureum";
        inputEl.disabled = false;
        avatarEl.textContent = (data.botName || "A").charAt(0).toUpperCase();
        if (data.primaryColor) {
          wrapper.style.setProperty("--aw-primary", data.primaryColor);
          wrapper.style.setProperty("--aw-primary-hover", adjustColor(data.primaryColor, -15));
          wrapper.style.setProperty("--aw-primary-text", bestTextColor(data.primaryColor));
        }
      })
      .catch(function () {
        statusEl.textContent = "Currently unavailable";
        inputEl.disabled = true;
        sendBtn.disabled = true;
      });
  }

  function togglePanel() {
    isOpen = !isOpen;
    panel.classList.toggle("aw-hidden", !isOpen);
    bubble.classList.toggle("aw-hidden", isOpen);
    bubble.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) {
      inputEl.focus();
      if (messagesEl.children.length === 0 && config && config.welcomeMessage) {
        addMessage("assistant", config.welcomeMessage);
      }
    } else {
      bubble.focus();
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
    statusEl.textContent = "Responding...";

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
        var completed = false;

        function interrupted() {
          assistantDiv.textContent += (assistantDiv.textContent ? "\n\n" : "") + "The reply was interrupted or could not be saved. Please try again.";
          statusEl.textContent = "Temporarily unavailable";
        }

        function read() {
          reader.read().then(function (result) {
            if (result.done) {
              if (!completed) interrupted();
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
                } else if (data.type === "error") {
                  interrupted();
                  finish();
                  return;
                } else if (data.type === "done") {
                  completed = true;
                  statusEl.textContent = "Ask about Aureum";
                  finish();
                  return;
                }
              } catch (_) {}
            }
            read();
          }).catch(function () { interrupted(); finish(); });
        }
        read();
      })
      .catch(function () {
        assistantDiv.textContent = "Chat is temporarily unavailable. Please try again.";
        statusEl.textContent = "Temporarily unavailable";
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

  function relativeLuminance(hex) {
    var raw = hex.replace("#", "");
    function linear(channel) {
      var value = parseInt(channel, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * linear(raw.slice(0, 2))
      + 0.7152 * linear(raw.slice(2, 4))
      + 0.0722 * linear(raw.slice(4, 6));
  }

  function bestTextColor(hex) {
    var surface = relativeLuminance(hex);
    var navy = relativeLuminance("#172033");
    return 1.05 / (surface + 0.05) >= (surface + 0.05) / (navy + 0.05)
      ? "#ffffff" : "#172033";
  }

  function getStyles() {
    return [
      ":host { all: initial; }",
      ".aw-wrapper { --aw-primary:#1A1A2E; --aw-primary-hover:#292943; --aw-primary-text:#fff; --aw-gold:#C8A951; --aw-bg:#fff; --aw-text:#172033; --aw-muted:#667085; --aw-border:#e7e5df; font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; font-size:14px; line-height:1.5; position:fixed; bottom:max(20px,env(safe-area-inset-bottom)); right:max(20px,env(safe-area-inset-right)); z-index:2147483647; color:var(--aw-text); }",
      ".aw-hidden { display:none !important; }",
      ".aw-bubble { position:relative; width:58px; height:58px; border-radius:18px; border:1px solid rgba(200,169,81,.7); background:var(--aw-primary); color:var(--aw-primary-text); cursor:pointer; display:flex; align-items:center; justify-content:center; box-shadow:0 12px 32px rgba(17,24,39,.25); transition:transform .2s,background .2s; }",
      ".aw-bubble::after { content:''; position:absolute; top:9px; right:9px; width:6px; height:6px; border-radius:50%; background:var(--aw-gold); }",
      ".aw-bubble:hover { background:var(--aw-primary-hover); transform:translateY(-2px); }",
      ".aw-panel { width:380px; max-width:calc(100vw - 40px); height:560px; max-height:calc(100dvh - 100px); min-height:320px; background:var(--aw-bg); border:1px solid var(--aw-border); border-radius:18px; box-shadow:0 22px 70px rgba(17,24,39,.23); display:flex; flex-direction:column; overflow:hidden; animation:aw-rise .22s ease-out; }",
      "@keyframes aw-rise { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }",
      ".aw-header { display:flex; align-items:center; justify-content:space-between; min-height:72px; padding:12px 16px; gap:10px; background:var(--aw-primary); color:var(--aw-primary-text); border-bottom:3px solid var(--aw-gold); flex-shrink:0; }",
      ".aw-header-info { display:flex; align-items:center; gap:10px; min-width:0; }",
      ".aw-avatar { width:40px; height:40px; border-radius:12px; border:1px solid rgba(255,255,255,.35); background:rgba(255,255,255,.15); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:16px; flex-shrink:0; }",
      ".aw-bot-name { font-weight:700; font-size:14px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; max-width:230px; }",
      ".aw-status { font-size:11px; opacity:.88; }",
      ".aw-close { width:44px; height:44px; flex-shrink:0; border:0; border-radius:9px; background:transparent; color:inherit; cursor:pointer; display:flex; align-items:center; justify-content:center; }",
      ".aw-close:hover { background:rgba(255,255,255,.14); }",
      ".aw-messages { flex:1; min-height:0; overflow-y:auto; padding:18px 16px; display:flex; flex-direction:column; gap:10px; background:linear-gradient(#fff,#fbfaf7); }",
      ".aw-msg { max-width:85%; padding:10px 13px; border-radius:13px; overflow-wrap:anywhere; white-space:pre-wrap; font-size:13px; line-height:1.55; }",
      ".aw-msg-user { align-self:flex-end; background:var(--aw-primary); color:var(--aw-primary-text); border-bottom-right-radius:4px; }",
      ".aw-msg-assistant { align-self:flex-start; background:#f3f1eb; color:var(--aw-text); border-bottom-left-radius:4px; }",
      ".aw-msg-streaming { min-height:20px; }",
      ".aw-msg-streaming:empty::after { content:''; display:inline-block; width:6px; height:6px; border-radius:50%; background:var(--aw-gold); animation:aw-dots 1s infinite; }",
      "@keyframes aw-dots { 0%,100% { opacity:.3; } 50% { opacity:1; } }",
      ".aw-input-area { display:flex; align-items:flex-end; gap:8px; padding:12px; border-top:1px solid var(--aw-border); background:#fff; flex-shrink:0; }",
      ".aw-input { flex:1; min-width:0; min-height:44px; max-height:100px; border:1px solid var(--aw-border); border-radius:10px; padding:11px 12px; font:inherit; resize:none; outline:none; color:var(--aw-text); background:#fff; }",
      ".aw-input:focus { border-color:var(--aw-gold); box-shadow:0 0 0 3px rgba(200,169,81,.2); }",
      ".aw-input::placeholder { color:var(--aw-muted); }",
      ".aw-send { width:44px; height:44px; border:0; border-radius:10px; background:var(--aw-primary); color:var(--aw-primary-text); cursor:pointer; display:flex; align-items:center; justify-content:center; flex-shrink:0; }",
      ".aw-send:disabled { opacity:.48; cursor:default; }",
      ".aw-send:not(:disabled):hover { background:var(--aw-primary-hover); }",
      ".aw-bubble:focus-visible,.aw-close:focus-visible,.aw-send:focus-visible { outline:3px solid var(--aw-gold); outline-offset:3px; }",
      "@media (max-width:480px) { .aw-wrapper { bottom:max(10px,env(safe-area-inset-bottom)); right:10px; } .aw-panel { width:calc(100vw - 20px); max-width:420px; height:calc(100dvh - 88px); min-height:0; border-radius:16px; } }",
      "@media (prefers-reduced-motion:reduce) { .aw-panel { animation:none; } .aw-bubble { transition:none; } }"
    ].join("\n");
  }
})();
