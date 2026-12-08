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

  // State
  var config = null;
  var conversationId = null;
  var sessionToken = null;
  var registrationNonce = null;
  var resumeChecked = false;
  var isResuming = false;
  var STORAGE_KEY = "aureum-widget-session:" + BASE_URL + ":" + PUBLIC_KEY;
  var isOpen = false;
  var isLoading = false;
  var isTurnLimited = false;
  var cooldownUntil = 0;
  var isRegistering = false;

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
          '<div class="aw-avatar"><img class="aw-avatar-image" alt="" /></div>' +
          '<div><div class="aw-bot-name">Assistant</div><div class="aw-status">Connecting...</div></div>' +
        "</div>" +
        '<button class="aw-close" aria-label="Close Aureum chat">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
        "</button>" +
      "</div>" +
      '<div class="aw-intake">' +
        '<span class="aw-intro-label">AUREUM MALL & RESIDENCES</span>' +
        '<h2 class="aw-intro-title">Welcome to Aureum</h2>' +
        '<p class="aw-intro-message">Start a conversation with our AI concierge.</p>' +
        '<div class="aw-config-error aw-hidden" role="alert"><span>Chat could not load. Please try again.</span><button type="button" class="aw-retry">Retry</button></div>' +
        '<form class="aw-lead-form" novalidate>' +
          '<label class="aw-field" for="aw-lead-name">Your name <span aria-hidden="true">*</span><input id="aw-lead-name" name="name" type="text" autocomplete="name" maxlength="80" required placeholder="Full name" /></label>' +
          '<label class="aw-field" for="aw-lead-phone">Phone number <span aria-hidden="true">*</span><input id="aw-lead-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="24" required placeholder="03xxxxxxxxx" /></label>' +
          '<label class="aw-field" for="aw-lead-email">Email <span class="aw-optional">Optional</span><input id="aw-lead-email" name="email" type="email" autocomplete="email" maxlength="160" placeholder="you@example.com" /></label>' +
          '<label class="aw-consent"><input class="aw-consent-input" type="checkbox" required /><span>I agree that Aureum may use my details to respond to my enquiry and contact me about this conversation.</span></label>' +
          '<p id="aw-form-error" class="aw-form-error aw-hidden" role="alert"></p>' +
          '<button class="aw-start" type="submit" disabled>Start chat <span aria-hidden="true"></span></button>' +
          '<small class="aw-ai-note">AI concierge � Your details stay with your enquiry</small>' +
        '</form>' +
      '</div>' +
      '<div class="aw-messages aw-hidden" role="log" aria-live="polite" aria-relevant="additions text"></div>' +
      '<div class="aw-input-area aw-hidden">' +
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
  var intakeEl = wrapper.querySelector(".aw-intake");
  var formEl = wrapper.querySelector(".aw-lead-form");
  var formErrorEl = wrapper.querySelector(".aw-form-error");
  var configErrorEl = wrapper.querySelector(".aw-config-error");
  var retryBtn = wrapper.querySelector(".aw-retry");
  var startBtn = wrapper.querySelector(".aw-start");
  var nameEl = wrapper.querySelector("#aw-lead-name");
  var phoneEl = wrapper.querySelector("#aw-lead-phone");
  var emailEl = wrapper.querySelector("#aw-lead-email");
  var consentEl = wrapper.querySelector(".aw-consent-input");
  var messagesEl = wrapper.querySelector(".aw-messages");
  var composerEl = wrapper.querySelector(".aw-input-area");
  var inputEl = wrapper.querySelector(".aw-input");
  var sendBtn = wrapper.querySelector(".aw-send");
  var botNameEl = wrapper.querySelector(".aw-bot-name");
  var statusEl = wrapper.querySelector(".aw-status");
  var avatarImageEl = wrapper.querySelector(".aw-avatar-image");
  avatarImageEl.src = BASE_URL + "/brand/aureum-mark-512.webp";
  inputEl.disabled = true;

  // Events
  bubble.addEventListener("click", togglePanel);
  closeBtn.addEventListener("click", togglePanel);
  retryBtn.addEventListener("click", fetchConfig);
  formEl.addEventListener("submit", registerLead);
  [nameEl, phoneEl, emailEl, consentEl].forEach(function (field) {
    field.addEventListener("input", function () { registrationNonce = null; clearFormError(); });
    field.addEventListener("change", function () { registrationNonce = null; clearFormError(); });
  });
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
    sendBtn.disabled = !sessionToken || isTurnLimited || Date.now() < cooldownUntil || !inputEl.value.trim();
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
        statusEl.textContent = "AI concierge";
        wrapper.querySelector(".aw-intro-title").textContent = "Welcome to Aureum";
        wrapper.querySelector(".aw-intro-message").textContent = data.welcomeMessage || "Start a conversation with our AI concierge.";
        configErrorEl.classList.add("aw-hidden");
        startBtn.disabled = isRegistering || isResuming;
        if (sessionToken) inputEl.disabled = false;
        if (!resumeChecked && !sessionToken && !isResuming) {
          var saved = readSavedSession();
          if (saved) resumeSession(saved);
          else resumeChecked = true;
        }
        if (data.primaryColor) {
          wrapper.style.setProperty("--aw-primary", data.primaryColor);
          wrapper.style.setProperty("--aw-primary-hover", adjustColor(data.primaryColor, -15));
          wrapper.style.setProperty("--aw-primary-text", bestTextColor(data.primaryColor));
        }
      })
      .catch(function () {
        statusEl.textContent = "Currently unavailable";
        configErrorEl.classList.remove("aw-hidden");
        startBtn.disabled = true;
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
      (sessionToken ? inputEl : nameEl).focus();
    } else {
      bubble.focus();
    }
  }

  function clearFormError() {
    formErrorEl.textContent = "";
    formErrorEl.classList.add("aw-hidden");
    [nameEl, phoneEl, emailEl, consentEl].forEach(function (field) {
      field.removeAttribute("aria-invalid");
    });
  }

  function formError(message, field) {
    formErrorEl.textContent = message;
    formErrorEl.classList.remove("aw-hidden");
    if (field) {
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }
  }

  function newRegistrationNonce() {
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error("Secure chat is unavailable. Reload this page over HTTPS.");
    }
    var bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function readSavedSession() {
    try {
      var value = window.sessionStorage.getItem(STORAGE_KEY);
      if (!value) return null;
      var saved = JSON.parse(value);
      if (saved && typeof saved.conversationId === "string" && /^[a-f0-9-]{36}$/i.test(saved.conversationId)
        && typeof saved.sessionToken === "string" && /^[A-Za-z0-9_-]{43}$/.test(saved.sessionToken)) return saved;
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
    return null;
  }

  function saveSession() {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ conversationId: conversationId, sessionToken: sessionToken }));
    } catch {}
  }

  function clearSavedSession() {
    try { window.sessionStorage.removeItem(STORAGE_KEY); } catch {}
  }

  function resumeSession(saved) {
    if (isResuming) return;
    isResuming = true;
    formEl.classList.add("aw-hidden");
    startBtn.disabled = true;
    statusEl.textContent = "Restoring chat.";
    fetch(BASE_URL + "/api/widget/session?workspaceKey=" + encodeURIComponent(PUBLIC_KEY)
      + "&conversationId=" + encodeURIComponent(saved.conversationId), {
      headers: { "Authorization": "Bearer " + saved.sessionToken }
    })
      .then(function (response) {
        if (response.status === 401 || response.status === 404 || response.status === 410) {
          resumeChecked = true;
          showRegistration("Your previous chat has ended. Start a new conversation.");
          return null;
        }
        if (!response.ok) throw new Error("Restore unavailable");
        return response.json();
      })
      .then(function (data) {
        if (!data) return;
        if (data.conversationId !== saved.conversationId || !Array.isArray(data.messages)) {
          throw new Error("Invalid chat session");
        }
        resumeChecked = true;
        conversationId = saved.conversationId;
        sessionToken = saved.sessionToken;
        messagesEl.textContent = "";
        data.messages.slice(-20).forEach(function (message) {
          if ((message.role === "user" || message.role === "assistant") && typeof message.content === "string") {
            addMessage(message.role, message.content);
          }
        });
        showChat();
      })
      .catch(function () {
        // A temporary outage must not turn an existing lead into another registration.
        resumeChecked = false;
        statusEl.textContent = "Temporarily unavailable";
        configErrorEl.querySelector("span").textContent = "Could not restore your chat. Please retry.";
        configErrorEl.classList.remove("aw-hidden");
        startBtn.disabled = true;
      })
      .finally(function () { isResuming = false; });
  }

  function showRegistration(message) {
    clearSavedSession();
    sessionToken = null;
    conversationId = null;
    registrationNonce = null;
    isLoading = false;
    isTurnLimited = false;
    cooldownUntil = 0;
    formEl.classList.remove("aw-hidden");
    startBtn.disabled = !config;
    messagesEl.textContent = "";
    intakeEl.classList.remove("aw-hidden");
    messagesEl.classList.add("aw-hidden");
    composerEl.classList.add("aw-hidden");
    inputEl.disabled = true;
    sendBtn.disabled = true;
    statusEl.textContent = "AI concierge";
    if (message) formError(message);
    if (isOpen) nameEl.focus();
  }

  function showChat() {
    intakeEl.classList.add("aw-hidden");
    messagesEl.classList.remove("aw-hidden");
    composerEl.classList.remove("aw-hidden");
    inputEl.disabled = false;
    sendBtn.disabled = !inputEl.value.trim();
    statusEl.textContent = "AI concierge";
    if (!messagesEl.children.length) {
      addMessage("assistant", config.welcomeMessage || "Welcome to Aureum. How can I help?");
    }
    if (isOpen) inputEl.focus();
  }

  async function registerLead(event) {
    event.preventDefault();
    if (!config || isRegistering) return;
    clearFormError();
    var name = nameEl.value.trim();
    var phone = phoneEl.value.trim().replace(/[\s().-]/g, "");
    var email = emailEl.value.trim();
    if (name.length < 2 || name.length > 80) return formError("Enter your name (2 to 80 characters).", nameEl);
    if (!/^(?:03\d{9}|\+923\d{9})$/.test(phone)) {
      return formError("Enter a Pakistani mobile number such as 03xxxxxxxxx or +923xxxxxxxxx.", phoneEl);
    }
    if (email && !emailEl.validity.valid) return formError("Enter a valid email address or leave it blank.", emailEl);
    if (!consentEl.checked) return formError("Please agree to be contacted about your enquiry.", consentEl);

    try {
      if (!registrationNonce) registrationNonce = newRegistrationNonce();
    } catch (error) {
      return formError(error.message || "Secure chat is unavailable.");
    }

    isRegistering = true;
    startBtn.disabled = true;
    var startLabel = startBtn.innerHTML;
    startBtn.textContent = "Starting chat.";
    statusEl.textContent = "Starting chat.";
    try {
      var response = await fetch(BASE_URL + "/api/widget/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceKey: PUBLIC_KEY,
          registrationNonce: registrationNonce,
          name: name,
          phone: phone,
          email: email,
          consent: true
        })
      });
      var data = await response.json().catch(function () { return null; });
      if (!response.ok) {
        var serverMessage = data && data.error && typeof data.error.message === "string"
          ? data.error.message : "Could not start chat. Please try again.";
        throw new Error(serverMessage);
      }
      if (!data || typeof data.conversationId !== "string" || !/^[a-f0-9-]{36}$/i.test(data.conversationId)
        || typeof data.sessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.sessionToken)) {
        throw new Error("Chat registration returned an incomplete response. Please try again.");
      }
      conversationId = data.conversationId;
      sessionToken = data.sessionToken;
      registrationNonce = null;
      resumeChecked = true;
      saveSession();
      showChat();
    } catch (error) {
      statusEl.textContent = "Registration unavailable";
      formError(error && error.message ? error.message : "Could not start chat. Please try again.");
    } finally {
      isRegistering = false;
      startBtn.innerHTML = startLabel;
      startBtn.disabled = !config || isResuming;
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
    if (!text || isLoading || isTurnLimited || Date.now() < cooldownUntil || !config || !sessionToken || !conversationId) return;

    var userDiv = addMessage("user", text);
    inputEl.value = "";
    inputEl.style.height = "auto";
    sendBtn.disabled = true;
    isLoading = true;
    statusEl.textContent = "Responding...";

    var assistantDiv = document.createElement("div");
    assistantDiv.className = "aw-msg aw-msg-assistant aw-msg-streaming";
    var typingEl = document.createElement("span");
    typingEl.className = "aw-typing";
    typingEl.innerHTML = '<span></span><span></span><span></span>';
    assistantDiv.appendChild(typingEl);
    messagesEl.appendChild(assistantDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    var turnId = crypto.randomUUID();
    fetch(BASE_URL + "/api/widget/chat-stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + sessionToken },
      body: JSON.stringify({
        message: text,
        conversationId: conversationId,
        turnId: turnId,
        workspaceKey: PUBLIC_KEY,
      }),
    })
      .then(function (response) {
        if (response.status === 401 || response.status === 404 || response.status === 410) {
          showRegistration("This chat session ended. Start a new conversation.");
          throw new Error("Chat session ended");
        }
        if (response.status === 429) {
          return response.json().catch(function () { return null; }).then(function (problem) {
            userDiv.remove();
            assistantDiv.remove();
            inputEl.value = text;
            inputEl.style.height = "auto";
            inputEl.style.height = Math.min(inputEl.scrollHeight, 100) + "px";
            var code = problem && problem.error && problem.error.code;
            if (code === "turn_limit") {
              isTurnLimited = true;
              statusEl.textContent = "Message limit reached";
              var notice = addMessage("assistant", "This conversation has reached its message limit. Start another chat to continue.");
              var restart = document.createElement("button");
              restart.type = "button";
              restart.className = "aw-new-chat";
              restart.textContent = "Start another chat";
              restart.addEventListener("click", function () {
                consentEl.checked = false;
                showRegistration("Start a new conversation to continue.");
              });
              notice.appendChild(restart);
              if (isOpen) restart.focus();
            } else {
              var retryAfter = response.headers && response.headers.get("Retry-After");
              var seconds = Number(retryAfter);
              if (!Number.isFinite(seconds) || seconds < 1) seconds = 3;
              seconds = Math.min(30, Math.ceil(seconds));
              cooldownUntil = Date.now() + seconds * 1000;
              statusEl.textContent = "Please wait a moment";
              addMessage("assistant", "Please wait " + seconds + " seconds before sending another message.");
              if (isOpen) inputEl.focus();
              window.setTimeout(function () {
                if (!sessionToken || isTurnLimited || Date.now() < cooldownUntil) return;
                statusEl.textContent = "Ask about Aureum";
                sendBtn.disabled = !sessionToken || !inputEl.value.trim();
              }, seconds * 1000);
            }
            throw new Error("Chat limit handled");
          });
        }
        if (!response.ok || !response.body) {
          throw new Error("Stream failed");
        }
        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var buffer = "";
        var completed = false;

        function interrupted() {
          if (!assistantDiv.textContent) {
            assistantDiv.textContent = "The reply was interrupted. Please try again.";
          }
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
                if (data.type === "token") {
                  if (typingEl.parentNode) typingEl.remove();
                  assistantDiv.textContent += data.token;
                  messagesEl.scrollTop = messagesEl.scrollHeight;
                } else if (data.type === "error") {
                  interrupted();
                  finish();
                  return;
                } else if (data.type === "done") {
                  completed = true;
                  if (typeof data.remainingTurns === "number" && data.remainingTurns <= 0) {
                    isTurnLimited = true;
                    statusEl.textContent = "Message limit reached";
                  } else {
                    statusEl.textContent = "Ask about Aureum";
                  }
                  finish();
                  return;
                }
              } catch {}
            }
            read();
          }).catch(function () { interrupted(); finish(); });
        }
        read();
      })
      .catch(function (error) {
        if (error && (error.message === "Chat session ended" || error.message === "Chat limit handled")) return finish();
        assistantDiv.textContent = "Chat is temporarily unavailable. Please try again.";
        statusEl.textContent = "Temporarily unavailable";
        finish();
      });

    function finish() {
      assistantDiv.classList.remove("aw-msg-streaming");
      isLoading = false;
      sendBtn.disabled = !sessionToken || isTurnLimited || Date.now() < cooldownUntil || !inputEl.value.trim();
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
    return 1.05 / (surface + 0.05) >= (surface + 0.05) / 0.05
      ? "#ffffff" : "#000000";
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
      ".aw-avatar { width:40px; height:40px; border-radius:12px; border:1px solid rgba(255,255,255,.35); background:rgba(255,255,255,.13); display:flex; align-items:center; justify-content:center; flex-shrink:0; overflow:hidden; }",
      ".aw-avatar-image { width:34px; height:34px; object-fit:contain; }",
      ".aw-bot-name { font-weight:700; font-size:14px; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; max-width:230px; }",
      ".aw-status { font-size:11px; opacity:.88; }",
      ".aw-close { width:44px; height:44px; flex-shrink:0; border:0; border-radius:9px; background:transparent; color:inherit; cursor:pointer; display:flex; align-items:center; justify-content:center; }",
      ".aw-close:hover { background:rgba(255,255,255,.14); }",
      ".aw-intake { flex:1; min-height:0; overflow-y:auto; padding:18px; background:linear-gradient(#fff,#fbfaf7); }",
      ".aw-intro-label { display:block; color:#94732b; font-size:10px; font-weight:800; letter-spacing:.12em; }",
      ".aw-intro-title { margin:5px 0 6px; color:#172033; font-size:20px; line-height:1.2; letter-spacing:-.025em; }",
      ".aw-intro-message { margin:0 0 16px; color:var(--aw-muted); font-size:12px; line-height:1.5; white-space:pre-wrap; }",
      ".aw-lead-form { display:grid; gap:12px; }",
      ".aw-field { display:grid; gap:5px; color:#344054; font-size:12px; font-weight:650; }",
      ".aw-field > span[aria-hidden] { color:#a46719; }",
      ".aw-optional { margin-left:4px; color:#8b93a1; font-size:10px; font-weight:500; }",
      ".aw-field input { width:100%; box-sizing:border-box; min-height:44px; padding:10px 12px; border:1px solid #d9dce3; border-radius:9px; background:#fff; color:var(--aw-text); font:inherit; font-size:13px; font-weight:400; outline:none; }",
      ".aw-field input::placeholder { color:#98a2b3; }",
      ".aw-field input:focus { border-color:var(--aw-gold); box-shadow:0 0 0 3px rgba(200,169,81,.18); }",
      ".aw-field input[aria-invalid=true] { border-color:#d92d20; }",
      ".aw-consent { display:flex; align-items:flex-start; gap:9px; color:#526075; font-size:11px; line-height:1.5; cursor:pointer; }",
      ".aw-consent input { flex:0 0 auto; width:18px; height:18px; margin:0; accent-color:var(--aw-primary); cursor:pointer; }",
      ".aw-consent input[aria-invalid=true] { outline:2px solid #d92d20; outline-offset:2px; }",
      ".aw-form-error { margin:0; padding:9px 10px; border-radius:8px; background:#fef3f2; color:#b42318; font-size:11px; line-height:1.45; }",
      ".aw-config-error { display:flex; align-items:center; justify-content:space-between; gap:8px; margin:0 0 12px; padding:10px; border-radius:8px; background:#fef3f2; color:#b42318; font-size:11px; }",
      ".aw-retry { min-height:44px; padding:6px 9px; border:1px solid #fecdca; border-radius:7px; background:#fff; color:#b42318; font:inherit; font-weight:700; cursor:pointer; }",
      ".aw-start { display:flex; align-items:center; justify-content:center; gap:8px; min-height:46px; padding:10px 14px; border:0; border-radius:9px; background:var(--aw-primary); color:var(--aw-primary-text); font:inherit; font-size:13px; font-weight:700; cursor:pointer; }",
      ".aw-start:not(:disabled):hover { background:var(--aw-primary-hover); }",
      ".aw-start:disabled { opacity:.55; cursor:wait; }",
      ".aw-ai-note { display:block; color:#8b93a1; text-align:center; font-size:10px; }",
      ".aw-messages { flex:1; min-height:0; overflow-y:auto; padding:18px 16px; display:flex; flex-direction:column; gap:10px; background:linear-gradient(#fff,#fbfaf7); }",
      ".aw-msg { max-width:85%; padding:10px 13px; border-radius:13px; overflow-wrap:anywhere; white-space:pre-wrap; font-size:13px; line-height:1.55; }",
      ".aw-msg-user { align-self:flex-end; background:var(--aw-primary); color:var(--aw-primary-text); border-bottom-right-radius:4px; }",
      ".aw-msg-assistant { align-self:flex-start; background:#f3f1eb; color:var(--aw-text); border-bottom-left-radius:4px; }",
      ".aw-msg-streaming { min-height:20px; }",
      ".aw-new-chat { display:block; min-height:44px; margin-top:10px; padding:8px 12px; border:1px solid var(--aw-primary); border-radius:8px; background:#fff; color:var(--aw-primary); font:inherit; font-weight:700; cursor:pointer; }",
      ".aw-new-chat:focus-visible { outline:3px solid var(--aw-gold); outline-offset:3px; }",
      ".aw-typing { display:inline-flex; align-items:center; gap:4px; height:20px; }",
      ".aw-typing span { width:7px; height:7px; border-radius:50%; background:var(--aw-gold); animation:aw-bounce 1.4s ease-in-out infinite; }",
      ".aw-typing span:nth-child(2) { animation-delay:0.2s; }",
      ".aw-typing span:nth-child(3) { animation-delay:0.4s; }",
      "@keyframes aw-bounce { 0%,60%,100% { transform:translateY(0); opacity:.4; } 30% { transform:translateY(-5px); opacity:1; } }",
      ".aw-input-area { display:flex; align-items:flex-end; gap:8px; padding:12px; border-top:1px solid var(--aw-border); background:#fff; flex-shrink:0; }",
      ".aw-input { flex:1; min-width:0; min-height:44px; max-height:100px; border:1px solid var(--aw-border); border-radius:10px; padding:11px 12px; font:inherit; resize:none; outline:none; color:var(--aw-text); background:#fff; }",
      ".aw-input:focus { border-color:var(--aw-gold); box-shadow:0 0 0 3px rgba(200,169,81,.2); }",
      ".aw-input::placeholder { color:var(--aw-muted); }",
      ".aw-send { width:44px; height:44px; border:0; border-radius:10px; background:var(--aw-primary); color:var(--aw-primary-text); cursor:pointer; display:flex; align-items:center; justify-content:center; flex-shrink:0; }",
      ".aw-send:disabled { opacity:.48; cursor:default; }",
      ".aw-send:not(:disabled):hover { background:var(--aw-primary-hover); }",
      ".aw-bubble:focus-visible,.aw-close:focus-visible,.aw-send:focus-visible,.aw-start:focus-visible,.aw-retry:focus-visible,.aw-field input:focus-visible,.aw-consent input:focus-visible { outline:3px solid var(--aw-gold); outline-offset:3px; }",
      "@media (max-width:480px) { .aw-wrapper { bottom:max(10px,env(safe-area-inset-bottom)); right:10px; } .aw-panel { width:calc(100vw - 20px); max-width:420px; height:calc(100dvh - 88px); min-height:0; border-radius:16px; } }",
      "@media (prefers-reduced-motion:reduce) { .aw-panel { animation:none; } .aw-bubble { transition:none; } }"
    ].join("\n");
  }
})();


