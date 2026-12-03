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
  var LANGUAGE_KEY = "aureum-widget-language:" + BASE_URL + ":" + PUBLIC_KEY;
  var locale = readSavedLocale();
  var welcomeNode = null;
  var isOpen = false;
  var isLoading = false;
  var isTurnLimited = false;
  var cooldownUntil = 0;
  var isRegistering = false;

  var COPY = {
    en: {
      bubble: "Open Aureum chat", panel: "Aureum chat", close: "Close Aureum chat",
      language: "Language", chooseLanguage: "Choose chat language",
      connecting: "Connecting...", status: "AI concierge", unavailable: "Currently unavailable",
      configFailed: "Chat could not load. Please try again.", retry: "Retry",
      title: "Welcome to Aureum", intro: "Start a conversation with our AI concierge.",
      name: "Your name", fullName: "Full name", phone: "Phone number", email: "Email",
      optional: "Optional", consent: "I agree that Aureum may use my details to respond to my enquiry and contact me about this conversation.",
      start: "Start chat", note: "AI concierge · Your details stay with your enquiry",
      placeholder: "Ask about Aureum...", composerLabel: "Message Aureum concierge", send: "Send message", welcome: "Welcome to Aureum. How can I help?",
      nameError: "Enter your name (2 to 80 characters).", phoneError: "Enter a Pakistani mobile number such as 03xxxxxxxxx or +923xxxxxxxxx.",
      emailError: "Enter a valid email address or leave it blank.", consentError: "Please agree to be contacted about your enquiry.",
      secureError: "Secure chat is unavailable. Reload this page over HTTPS.",
      starting: "Starting chat…", registrationUnavailable: "Registration unavailable",
      registrationFailed: "Could not start chat. Please try again.",
      registrationConflict: "This registration cannot be resumed. Start a new chat.",
      registrationLimited: "Please try again later.",
      incomplete: "Chat registration returned an incomplete response. Please try again.",
      restoring: "Restoring chat…", restoreFailed: "Could not restore your chat. Please retry.",
      previousEnded: "Your previous chat has ended. Start a new conversation.",
      sessionEnded: "This chat session ended. Start a new conversation.",
      responding: "Responding...", interrupted: "The reply was interrupted or could not be saved. Please try again.",
      chatUnavailable: "Chat is temporarily unavailable. Please try again.",
      temporaryUnavailable: "Temporarily unavailable", limitStatus: "Message limit reached",
      limitMessage: "This conversation has reached its message limit. Start another chat to continue.",
      anotherChat: "Start another chat", startNew: "Start a new conversation to continue.",
      waitStatus: "Please wait a moment", waitSeconds: "Please wait {seconds} seconds before sending another message.",
      askStatus: "Ask about Aureum"
    },
    ur: {
      bubble: "Aureum چیٹ کھولیں", panel: "Aureum چیٹ", close: "Aureum چیٹ بند کریں",
      language: "زبان", chooseLanguage: "چیٹ کی زبان منتخب کریں",
      connecting: "رابطہ ہو رہا ہے…", status: "AI رہنما", unavailable: "فی الحال دستیاب نہیں",
      configFailed: "چیٹ لوڈ نہیں ہو سکی۔ دوبارہ کوشش کریں۔", retry: "دوبارہ کوشش",
      title: "Aureum میں خوش آمدید", intro: "ہمارے AI رہنما سے بات شروع کریں۔",
      name: "آپ کا نام", fullName: "پورا نام", phone: "فون نمبر", email: "ای میل",
      optional: "اختیاری", consent: "میں اتفاق کرتا/کرتی ہوں کہ Aureum میری معلومات کو میری درخواست کا جواب دینے اور اسی گفتگو کے بارے میں مجھ سے رابطہ کرنے کے لیے استعمال کر سکتا ہے۔",
      start: "چیٹ شروع کریں", note: "AI رہنما · آپ کی معلومات اسی درخواست کے ساتھ رہتی ہیں",
      placeholder: "Aureum کے بارے میں پوچھیں…", composerLabel: "Aureum رہنما کو پیغام", send: "پیغام بھیجیں", welcome: "Aureum میں خوش آمدید۔ میں آپ کی کیا مدد کر سکتا/سکتی ہوں؟",
      nameError: "اپنا نام درج کریں (2 سے 80 حروف)۔", phoneError: "پاکستانی موبائل نمبر درج کریں، مثلاً 03xxxxxxxxx یا +923xxxxxxxxx۔",
      emailError: "درست ای میل درج کریں یا اسے خالی چھوڑ دیں۔", consentError: "براہ کرم اپنی درخواست کے بارے میں رابطے کی اجازت دیں۔",
      secureError: "محفوظ چیٹ دستیاب نہیں۔ صفحہ HTTPS پر دوبارہ کھولیں۔",
      starting: "چیٹ شروع ہو رہی ہے…", registrationUnavailable: "رجسٹریشن دستیاب نہیں",
      registrationFailed: "چیٹ شروع نہیں ہو سکی۔ دوبارہ کوشش کریں۔",
      registrationConflict: "یہ رجسٹریشن بحال نہیں ہو سکتی۔ نئی چیٹ شروع کریں۔",
      registrationLimited: "براہ کرم بعد میں دوبارہ کوشش کریں۔",
      incomplete: "چیٹ رجسٹریشن کا جواب نامکمل ہے۔ دوبارہ کوشش کریں۔",
      restoring: "چیٹ بحال ہو رہی ہے…", restoreFailed: "چیٹ بحال نہیں ہو سکی۔ دوبارہ کوشش کریں۔",
      previousEnded: "آپ کی پچھلی چیٹ ختم ہو گئی ہے۔ نئی گفتگو شروع کریں۔",
      sessionEnded: "یہ چیٹ ختم ہو گئی ہے۔ نئی گفتگو شروع کریں۔",
      responding: "جواب تیار ہو رہا ہے…", interrupted: "جواب مکمل یا محفوظ نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
      chatUnavailable: "چیٹ عارضی طور پر دستیاب نہیں۔ دوبارہ کوشش کریں۔",
      temporaryUnavailable: "عارضی طور پر دستیاب نہیں", limitStatus: "پیغامات کی حد پوری ہو گئی",
      limitMessage: "اس گفتگو میں پیغامات کی حد پوری ہو گئی ہے۔ جاری رکھنے کے لیے نئی چیٹ شروع کریں۔",
      anotherChat: "نئی چیٹ شروع کریں", startNew: "جاری رکھنے کے لیے نئی گفتگو شروع کریں۔",
      waitStatus: "براہ کرم کچھ دیر انتظار کریں", waitSeconds: "اگلا پیغام بھیجنے سے پہلے {seconds} سیکنڈ انتظار کریں۔",
      askStatus: "Aureum کے بارے میں پوچھیں"
    },
    "ur-Latn": {
      bubble: "Aureum chat kholen", panel: "Aureum chat", close: "Aureum chat band karen",
      language: "Zabaan", chooseLanguage: "Chat ki zabaan chunein",
      connecting: "Rabita ho raha hai…", status: "AI rehnuma", unavailable: "Filhal dastiyab nahin",
      configFailed: "Chat load nahin ho saki. Dobara koshish karen.", retry: "Dobara koshish",
      title: "Aureum mein khush aamdeed", intro: "Hamare AI rehnuma se guftagu shuru karen.",
      name: "Aap ka naam", fullName: "Poora naam", phone: "Phone number", email: "Email",
      optional: "Ikhtiyari", consent: "Main razamand hoon ke Aureum meri maloomat meri enquiry ka jawab dene aur isi guftagu ke bare mein mujh se rabta karne ke liye istemal kare.",
      start: "Chat shuru karen", note: "AI rehnuma · Aap ki maloomat isi enquiry ke saath rehti hain",
      placeholder: "Aureum ke bare mein poochein…", composerLabel: "Aureum rehnuma ko paigham", send: "Paigham bhejein", welcome: "Aureum mein khush aamdeed. Main aap ki kya madad kar sakta/sakti hoon?",
      nameError: "Apna naam likhein (2 se 80 huroof).", phoneError: "Pakistani mobile number likhein, jaise 03xxxxxxxxx ya +923xxxxxxxxx.",
      emailError: "Durust email likhein ya khali chhor dein.", consentError: "Apni enquiry ke bare mein rabte ki ijazat dein.",
      secureError: "Mehfooz chat dastiyab nahin. Safha HTTPS par dobara kholen.",
      starting: "Chat shuru ho rahi hai…", registrationUnavailable: "Registration dastiyab nahin",
      registrationFailed: "Chat shuru nahin ho saki. Dobara koshish karen.",
      registrationConflict: "Yeh registration bahal nahin ho sakti. Nayi chat shuru karen.",
      registrationLimited: "Baad mein dobara koshish karen.",
      incomplete: "Chat registration ka jawab mukammal nahin. Dobara koshish karen.",
      restoring: "Chat bahal ho rahi hai…", restoreFailed: "Chat bahal nahin ho saki. Dobara koshish karen.",
      previousEnded: "Pichhli chat khatam ho gayi hai. Nayi guftagu shuru karen.",
      sessionEnded: "Yeh chat khatam ho gayi hai. Nayi guftagu shuru karen.",
      responding: "Jawab tayyar ho raha hai…", interrupted: "Jawab mukammal ya mehfooz nahin ho saka. Dobara koshish karen.",
      chatUnavailable: "Chat filhal dastiyab nahin. Dobara koshish karen.",
      temporaryUnavailable: "Filhal dastiyab nahin", limitStatus: "Paighamon ki had poori ho gayi",
      limitMessage: "Is guftagu mein paighamon ki had poori ho gayi hai. Jari rakhne ke liye nayi chat shuru karen.",
      anotherChat: "Nayi chat shuru karen", startNew: "Jari rakhne ke liye nayi guftagu shuru karen.",
      waitStatus: "Kuch dair intezar karen", waitSeconds: "Agla paigham bhejne se pehle {seconds} second intezar karen.",
      askStatus: "Aureum ke bare mein poochein"
    }
  };

  function t(key) { return COPY[locale][key] || COPY.en[key]; }

  function readSavedLocale() {
    try {
      var saved = window.sessionStorage.getItem(LANGUAGE_KEY);
      if (saved === "en" || saved === "ur" || saved === "ur-Latn") return saved;
    } catch {}
    return "en";
  }

  function saveLocale() {
    try { window.sessionStorage.setItem(LANGUAGE_KEY, locale); } catch {}
  }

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
      '<div class="aw-language-row"><label class="aw-language-label" for="aw-language">Language</label><select id="aw-language" class="aw-language-select"><option value="en">English</option><option value="ur">اردو</option><option value="ur-Latn">Roman Urdu</option></select></div>' +
      '<div class="aw-intake">' +
        '<span class="aw-intro-label">AUREUM MALL & RESIDENCES</span>' +
        '<h2 class="aw-intro-title">Welcome to Aureum</h2>' +
        '<p class="aw-intro-message">Start a conversation with our AI concierge.</p>' +
        '<div class="aw-config-error aw-hidden" role="alert"><span>Chat could not load. Please try again.</span><button type="button" class="aw-retry">Retry</button></div>' +
        '<form class="aw-lead-form" novalidate>' +
          '<label class="aw-field" for="aw-lead-name"><span><span class="aw-name-label">Your name</span> <span aria-hidden="true">*</span></span><input id="aw-lead-name" name="name" type="text" autocomplete="name" maxlength="80" required placeholder="Full name" /></label>' +
          '<label class="aw-field" for="aw-lead-phone"><span><span class="aw-phone-label">Phone number</span> <span aria-hidden="true">*</span></span><input id="aw-lead-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="24" required placeholder="03xxxxxxxxx" /></label>' +
          '<label class="aw-field" for="aw-lead-email"><span><span class="aw-email-label">Email</span> <span class="aw-optional">Optional</span></span><input id="aw-lead-email" name="email" type="email" autocomplete="email" maxlength="160" placeholder="you@example.com" /></label>' +
          '<label class="aw-consent"><input class="aw-consent-input" type="checkbox" required /><span class="aw-consent-copy">I agree that Aureum may use my details to respond to my enquiry and contact me about this conversation.</span></label>' +
          '<p id="aw-form-error" class="aw-form-error aw-hidden" role="alert"></p>' +
          '<button class="aw-start" type="submit" disabled><span class="aw-start-label">Start chat</span><span aria-hidden="true">→</span></button>' +
          '<small class="aw-ai-note">AI concierge · Your details stay with your enquiry</small>' +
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
  var languageSelect = wrapper.querySelector(".aw-language-select");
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

  function applyLocale() {
    panel.setAttribute("lang", locale === "ur-Latn" ? "ur-Latn" : locale);
    panel.setAttribute("dir", locale === "ur" ? "rtl" : "ltr");
    languageSelect.value = locale;
    languageSelect.setAttribute("aria-label", t("chooseLanguage"));
    wrapper.querySelector(".aw-language-label").textContent = t("language");
    bubble.setAttribute("aria-label", t("bubble"));
    panel.setAttribute("aria-label", t("panel"));
    closeBtn.setAttribute("aria-label", t("close"));
    retryBtn.textContent = t("retry");
    configErrorEl.querySelector("span").textContent = t("configFailed");
    wrapper.querySelector(".aw-intro-title").textContent = t("title");
    wrapper.querySelector(".aw-intro-message").textContent = locale === "en" && config?.welcomeMessage ? config.welcomeMessage : t("intro");
    wrapper.querySelector(".aw-name-label").textContent = t("name");
    nameEl.placeholder = t("fullName");
    wrapper.querySelector(".aw-phone-label").textContent = t("phone");
    wrapper.querySelector(".aw-email-label").textContent = t("email");
    wrapper.querySelector(".aw-optional").textContent = t("optional");
    wrapper.querySelector(".aw-consent-copy").textContent = t("consent");
    wrapper.querySelector(".aw-start-label").textContent = t("start");
    wrapper.querySelector(".aw-ai-note").textContent = t("note");
    inputEl.placeholder = t("placeholder");
    inputEl.setAttribute("aria-label", t("composerLabel"));
    sendBtn.setAttribute("aria-label", t("send"));
    if (welcomeNode && messagesEl.children.length === 1) {
      welcomeNode.textContent = locale === "en" && config?.welcomeMessage ? config.welcomeMessage : t("welcome");
    }
    if (!isLoading && !isRegistering && !isResuming && !isTurnLimited && !configErrorEl.classList.contains("aw-hidden")) {
      statusEl.textContent = t("unavailable");
    } else if (!isLoading && !isRegistering && !isResuming && !isTurnLimited && Date.now() >= cooldownUntil) {
      statusEl.textContent = config ? t("status") : t("connecting");
    }
  }

  // Events
  bubble.addEventListener("click", togglePanel);
  closeBtn.addEventListener("click", togglePanel);
  retryBtn.addEventListener("click", fetchConfig);
  languageSelect.addEventListener("change", function () {
    if (isLoading || isRegistering || isResuming || isTurnLimited || Date.now() < cooldownUntil) {
      languageSelect.value = locale;
      return;
    }
    var next = languageSelect.value;
    if (next !== "en" && next !== "ur" && next !== "ur-Latn") {
      languageSelect.value = locale;
      return;
    }
    locale = next;
    saveLocale();
    clearFormError();
    applyLocale();
  });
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
  applyLocale();
  fetchConfig();

  function fetchConfig() {
    fetch(BASE_URL + "/api/widget/config?key=" + encodeURIComponent(PUBLIC_KEY))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.error) throw new Error("Configuration unavailable");
        config = data;
        botNameEl.textContent = data.botName || "Aureum concierge";
        configErrorEl.classList.add("aw-hidden");
        applyLocale();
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
        statusEl.textContent = t("unavailable");
        configErrorEl.classList.remove("aw-hidden");
        configErrorEl.querySelector("span").textContent = t("configFailed");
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
    statusEl.textContent = t("restoring");
    languageSelect.disabled = true;
    fetch(BASE_URL + "/api/widget/session?workspaceKey=" + encodeURIComponent(PUBLIC_KEY)
      + "&conversationId=" + encodeURIComponent(saved.conversationId), {
      headers: { "Authorization": "Bearer " + saved.sessionToken }
    })
      .then(function (response) {
        if (response.status === 401 || response.status === 404 || response.status === 410) {
          resumeChecked = true;
          showRegistration(t("previousEnded"));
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
        statusEl.textContent = t("temporaryUnavailable");
        configErrorEl.querySelector("span").textContent = t("restoreFailed");
        configErrorEl.classList.remove("aw-hidden");
        startBtn.disabled = true;
      })
      .finally(function () { isResuming = false; languageSelect.disabled = false; });
  }

  function showRegistration(message) {
    clearSavedSession();
    sessionToken = null;
    conversationId = null;
    registrationNonce = null;
    isLoading = false;
    isTurnLimited = false;
    cooldownUntil = 0;
    languageSelect.disabled = false;
    welcomeNode = null;
    consentEl.checked = false;
    formEl.classList.remove("aw-hidden");
    startBtn.disabled = !config;
    messagesEl.textContent = "";
    intakeEl.classList.remove("aw-hidden");
    messagesEl.classList.add("aw-hidden");
    composerEl.classList.add("aw-hidden");
    inputEl.disabled = true;
    sendBtn.disabled = true;
    statusEl.textContent = t("status");
    if (message) formError(message);
    if (isOpen) nameEl.focus();
  }

  function showChat() {
    intakeEl.classList.add("aw-hidden");
    messagesEl.classList.remove("aw-hidden");
    composerEl.classList.remove("aw-hidden");
    inputEl.disabled = false;
    sendBtn.disabled = !inputEl.value.trim();
    statusEl.textContent = t("status");
    if (!messagesEl.children.length) {
      welcomeNode = addMessage("assistant", locale === "en" && config.welcomeMessage ? config.welcomeMessage : t("welcome"));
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
    if (name.length < 2 || name.length > 80) return formError(t("nameError"), nameEl);
    if (!/^(?:03\d{9}|\+923\d{9})$/.test(phone)) {
      return formError(t("phoneError"), phoneEl);
    }
    if (email && !emailEl.validity.valid) return formError(t("emailError"), emailEl);
    if (!consentEl.checked) return formError(t("consentError"), consentEl);

    try {
      if (!registrationNonce) registrationNonce = newRegistrationNonce();
    } catch (error) {
      return formError(t("secureError"));
    }

    isRegistering = true;
    startBtn.disabled = true;
    languageSelect.disabled = true;
    wrapper.querySelector(".aw-start-label").textContent = t("starting");
    statusEl.textContent = t("starting");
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
        var code = data && data.error && data.error.code;
        var problem = code === "registration_conflict" ? "registrationConflict"
          : code === "registration_limited" ? "registrationLimited"
          : code === "invalid_key" ? "registrationUnavailable" : "registrationFailed";
        statusEl.textContent = t("registrationUnavailable");
        formError(t(problem));
        return;
      }
      if (!data || typeof data.conversationId !== "string" || !/^[a-f0-9-]{36}$/i.test(data.conversationId)
        || typeof data.sessionToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.sessionToken)) {
        statusEl.textContent = t("registrationUnavailable");
        formError(t("incomplete"));
        return;
      }
      conversationId = data.conversationId;
      sessionToken = data.sessionToken;
      registrationNonce = null;
      resumeChecked = true;
      saveSession();
      showChat();
    } catch (error) {
      statusEl.textContent = t("registrationUnavailable");
      formError(t("registrationFailed"));
    } finally {
      isRegistering = false;
      wrapper.querySelector(".aw-start-label").textContent = t("start");
      languageSelect.disabled = false;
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
    statusEl.textContent = t("responding");
    languageSelect.disabled = true;

    var assistantDiv = document.createElement("div");
    assistantDiv.className = "aw-msg aw-msg-assistant aw-msg-streaming";
    assistantDiv.textContent = "";
    messagesEl.appendChild(assistantDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    // SSE streaming via fetch
    fetch(BASE_URL + "/api/widget/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + sessionToken },
      body: JSON.stringify({
        message: text,
        conversationId: conversationId,
        workspaceKey: PUBLIC_KEY,
        locale: locale,
      }),
    })
      .then(function (response) {
        if (response.status === 401 || response.status === 404 || response.status === 410) {
          showRegistration(t("sessionEnded"));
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
              languageSelect.disabled = true;
              statusEl.textContent = t("limitStatus");
              var notice = addMessage("assistant", t("limitMessage"));
              var restart = document.createElement("button");
              restart.type = "button";
              restart.className = "aw-new-chat";
              restart.textContent = t("anotherChat");
              restart.addEventListener("click", function () {
                showRegistration(t("startNew"));
              });
              notice.appendChild(restart);
              if (isOpen) restart.focus();
            } else {
              var retryAfter = response.headers && response.headers.get("Retry-After");
              var seconds = Number(retryAfter);
              if (!Number.isFinite(seconds) || seconds < 1) seconds = 3;
              seconds = Math.min(30, Math.ceil(seconds));
              cooldownUntil = Date.now() + seconds * 1000;
              languageSelect.disabled = true;
              statusEl.textContent = t("waitStatus");
              addMessage("assistant", t("waitSeconds").replace("{seconds}", String(seconds)));
              if (isOpen) inputEl.focus();
              function finishCooldown() {
                if (!sessionToken || isTurnLimited) return;
                var remaining = cooldownUntil - Date.now();
                if (remaining > 0) {
                  window.setTimeout(finishCooldown, remaining + 25);
                  return;
                }
                statusEl.textContent = t("askStatus");
                languageSelect.disabled = false;
                sendBtn.disabled = !inputEl.value.trim();
              }
              window.setTimeout(finishCooldown, seconds * 1000 + 25);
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
          assistantDiv.textContent += (assistantDiv.textContent ? "\n\n" : "") + t("interrupted");
          statusEl.textContent = t("temporaryUnavailable");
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
                  statusEl.textContent = t("askStatus");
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
        assistantDiv.textContent = t("chatUnavailable");
        statusEl.textContent = t("temporaryUnavailable");
        finish();
      });

    function finish() {
      assistantDiv.classList.remove("aw-msg-streaming");
      isLoading = false;
      languageSelect.disabled = isTurnLimited || Date.now() < cooldownUntil || isRegistering || isResuming;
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
      ".aw-language-row { display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:56px; box-sizing:border-box; padding:6px 16px; border-bottom:1px solid var(--aw-border); background:#fbfaf7; flex-shrink:0; }",
      ".aw-language-label { color:#536177; font-size:11px; font-weight:700; }",
      ".aw-language-select { min-width:142px; min-height:44px; padding:4px 10px; border:1px solid #d9dce3; border-radius:8px; background:#fff; color:#172033; font:inherit; font-size:12px; font-weight:650; cursor:pointer; }",
      ".aw-language-select:disabled { opacity:.6; cursor:wait; }",
      ".aw-intake { flex:1; min-height:0; overflow-y:auto; padding:18px; background:linear-gradient(#fff,#fbfaf7); }",
      ".aw-intro-label { display:block; color:#94732b; font-size:10px; font-weight:800; letter-spacing:.12em; }",
      ".aw-intro-title { margin:5px 0 6px; color:#172033; font-size:20px; line-height:1.2; letter-spacing:-.025em; }",
      ".aw-intro-message { margin:0 0 16px; color:var(--aw-muted); font-size:12px; line-height:1.5; white-space:pre-wrap; }",
      ".aw-lead-form { display:grid; gap:12px; }",
      ".aw-field { display:grid; gap:5px; color:#344054; font-size:12px; font-weight:650; }",
      ".aw-field [aria-hidden] { color:#a46719; }",
      ".aw-optional { margin-inline-start:4px; color:#8b93a1; font-size:10px; font-weight:500; }",
      ".aw-field input { width:100%; box-sizing:border-box; min-height:44px; padding:10px 12px; border:1px solid #d9dce3; border-radius:9px; background:#fff; color:var(--aw-text); font:inherit; font-size:13px; font-weight:400; outline:none; }",
      ".aw-field input::placeholder { color:#98a2b3; }",
      ".aw-field input[type=tel],.aw-field input[type=email] { direction:ltr; text-align:left; unicode-bidi:isolate; }",
      ".aw-field input:focus { border-color:var(--aw-gold); box-shadow:0 0 0 3px rgba(200,169,81,.18); }",
      ".aw-field input[aria-invalid=true] { border-color:#d92d20; }",
      ".aw-consent { display:flex; align-items:flex-start; gap:9px; color:#526075; font-size:11px; line-height:1.5; cursor:pointer; }",
      ".aw-panel[dir=rtl] .aw-consent { font-size:12px; line-height:1.6; }",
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
      ".aw-msg-streaming:empty::after { content:''; display:inline-block; width:6px; height:6px; border-radius:50%; background:var(--aw-gold); animation:aw-dots 1s infinite; }",
      "@keyframes aw-dots { 0%,100% { opacity:.3; } 50% { opacity:1; } }",
      ".aw-input-area { display:flex; align-items:flex-end; gap:8px; padding:12px; border-top:1px solid var(--aw-border); background:#fff; flex-shrink:0; }",
      ".aw-input { flex:1; min-width:0; min-height:44px; max-height:100px; border:1px solid var(--aw-border); border-radius:10px; padding:11px 12px; font:inherit; resize:none; outline:none; color:var(--aw-text); background:#fff; }",
      ".aw-input:focus { border-color:var(--aw-gold); box-shadow:0 0 0 3px rgba(200,169,81,.2); }",
      ".aw-input::placeholder { color:var(--aw-muted); }",
      ".aw-send { width:44px; height:44px; border:0; border-radius:10px; background:var(--aw-primary); color:var(--aw-primary-text); cursor:pointer; display:flex; align-items:center; justify-content:center; flex-shrink:0; }",
      ".aw-send:disabled { opacity:.48; cursor:default; }",
      ".aw-panel[dir=rtl] .aw-msg-user { border-bottom-right-radius:13px; border-bottom-left-radius:4px; text-align:right; }",
      ".aw-panel[dir=rtl] .aw-msg-assistant { border-bottom-left-radius:13px; border-bottom-right-radius:4px; text-align:right; }",
      ".aw-panel[dir=rtl] .aw-input { text-align:right; }",
      ".aw-send:not(:disabled):hover { background:var(--aw-primary-hover); }",
      ".aw-bubble:focus-visible,.aw-close:focus-visible,.aw-send:focus-visible,.aw-start:focus-visible,.aw-retry:focus-visible,.aw-language-select:focus-visible,.aw-field input:focus-visible,.aw-consent input:focus-visible { outline:3px solid var(--aw-gold); outline-offset:3px; }",
      "@media (max-width:480px) { .aw-wrapper { bottom:max(10px,env(safe-area-inset-bottom)); right:10px; } .aw-panel { width:calc(100vw - 20px); max-width:420px; height:calc(100dvh - 88px); min-height:0; border-radius:16px; } }",
      "@media (prefers-reduced-motion:reduce) { .aw-panel { animation:none; } .aw-bubble { transition:none; } }"
    ].join("\n");
  }
})();
