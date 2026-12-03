"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Icon, PageEyebrow } from "@/components/dashboard-primitives";
import styles from "./widget.module.css";

type WidgetSettings = {
  botName: string;
  welcomeMessage: string;
  primaryColor: string;
};
type WidgetSettingsResponse = WidgetSettings & { canEdit: boolean };
type EmbedKey = { publicKey: string; scriptUrl: string };
type Delivery = "idle" | "checking" | "reachable" | "failed";
type Device = "desktop" | "mobile";
type PreviewStage = "lead" | "conversation";
type PreviewLanguage = "en" | "ur" | "ur-Latn";
const PREVIEW_LANGUAGES: Array<{ value: PreviewLanguage; label: string }> = [
  { value: "en", label: "English" },
  { value: "ur", label: "اردو" },
  { value: "ur-Latn", label: "Roman Urdu" },
];
const PREVIEW_COPY = {
  en: {
    language: "Language", status: "AI concierge", title: "Welcome to Aureum",
    intro: "Start a conversation with our AI concierge.", name: "Your name",
    fullName: "Full name", phone: "Phone number", email: "Email", optional: "Optional",
    consent: "I agree that Aureum may use my details to respond to my enquiry and contact me about this conversation.",
    start: "Start chat", after: "After registration", welcome: "Welcome to Aureum. How can I help?",
    composer: "Preview only",
  },
  ur: {
    language: "زبان", status: "AI رہنما", title: "Aureum میں خوش آمدید",
    intro: "ہمارے AI رہنما سے بات شروع کریں۔", name: "آپ کا نام",
    fullName: "پورا نام", phone: "فون نمبر", email: "ای میل", optional: "اختیاری",
    consent: "میں اتفاق کرتا/کرتی ہوں کہ Aureum میری معلومات کو میری درخواست کا جواب دینے اور اسی گفتگو کے بارے میں مجھ سے رابطہ کرنے کے لیے استعمال کر سکتا ہے۔",
    start: "چیٹ شروع کریں", after: "رجسٹریشن کے بعد", welcome: "Aureum میں خوش آمدید۔ میں آپ کی کیا مدد کر سکتا/سکتی ہوں؟",
    composer: "صرف پیش منظر",
  },
  "ur-Latn": {
    language: "Zabaan", status: "AI rehnuma", title: "Aureum mein khush aamdeed",
    intro: "Hamare AI rehnuma se guftagu shuru karen.", name: "Aap ka naam",
    fullName: "Poora naam", phone: "Phone number", email: "Email", optional: "Ikhtiyari",
    consent: "Main razamand hoon ke Aureum meri maloomat meri enquiry ka jawab dene aur isi guftagu ke bare mein mujh se rabta karne ke liye istemal kare.",
    start: "Chat shuru karen", after: "Registration ke baad", welcome: "Aureum mein khush aamdeed. Main aap ki kya madad kar sakta/sakti hoon?",
    composer: "Sirf preview",
  },
} satisfies Record<PreviewLanguage, Record<string, string>>;

const COLORS = ["#1A1A2E", "#253858", "#42526E", "#886D32", "#C8A951", "#0F766E"];
const FALLBACK_COLOR = "#1A1A2E";
const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

function errorMessage(response: Response, body: unknown, fallback: string) {
  if (response.status === 401) return "Your session expired. Sign in again to manage the widget.";
  if (response.status === 403) return "Workspace administrator access is required to manage the widget.";
  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
    return body.error;
  }
  return fallback;
}

function isSettings(value: unknown): value is WidgetSettingsResponse {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.botName === "string"
    && typeof row.welcomeMessage === "string"
    && typeof row.primaryColor === "string"
    && isHex(row.primaryColor)
    && typeof row.canEdit === "boolean";
}

function isEmbed(value: unknown): value is EmbedKey {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (typeof row.publicKey !== "string" || typeof row.scriptUrl !== "string") return false;
  try {
    const url = new URL(row.scriptUrl);
    return url.protocol === "https:"
      && url.pathname === "/widget.js"
      && url.searchParams.get("key") === row.publicKey;
  } catch {
    return false;
  }
}

function previewTextColor(hex: string) {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
  const whiteContrast = 1.05 / (luminance + 0.05);
  const darkContrast = (luminance + 0.05) / 0.05;
  return whiteContrast >= darkContrast ? "#fff" : "#000";
}

export function WidgetDashboard() {
  const [saved, setSaved] = useState<WidgetSettings | null>(null);
  const [draft, setDraft] = useState<WidgetSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [embed, setEmbed] = useState<EmbedKey | null>(null);
  const [embedLoading, setEmbedLoading] = useState(true);
  const [embedError, setEmbedError] = useState<string | null>(null);
  const [embedRevision, setEmbedRevision] = useState(0);
  const [canEdit, setCanEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [device, setDevice] = useState<Device>("desktop");
  const [previewStage, setPreviewStage] = useState<PreviewStage>("lead");
  const [previewLanguage, setPreviewLanguage] = useState<PreviewLanguage>("en");
  const [delivery, setDelivery] = useState<Delivery>("idle");
  const [deliveryMessage, setDeliveryMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/widget/settings", { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorMessage(response, body, "Widget settings could not be loaded."));
        if (!isSettings(body)) throw new Error("Widget settings returned an incomplete response.");
        if (!controller.signal.aborted) {
          const settings = { botName: body.botName, welcomeMessage: body.welcomeMessage, primaryColor: body.primaryColor };
          setSaved(settings);
          setDraft(settings);
          setCanEdit(body.canEdit);
          setSettingsError(null);
          setSaveError(null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setSaved(null);
          setDraft(null);
          setCanEdit(false);
          setSettingsError(cause instanceof Error ? cause.message : "Widget settings could not be loaded.");
        }
      } finally {
        if (!controller.signal.aborted) setSettingsLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [settingsRevision]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/widget/embed-key", { cache: "no-store", signal: controller.signal });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorMessage(response, body, "Embed key could not be loaded."));
        if (!isEmbed(body)) throw new Error("Embed configuration returned an incomplete response.");
        if (!controller.signal.aborted) {
          setEmbed(body);
          setEmbedError(null);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setEmbed(null);
          setEmbedError(cause instanceof Error ? cause.message : "Embed key could not be loaded.");
        }
      } finally {
        if (!controller.signal.aborted) setEmbedLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [embedRevision]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(""), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const dirty = Boolean(saved && draft && (
    saved.botName !== draft.botName
    || saved.welcomeMessage !== draft.welcomeMessage
    || saved.primaryColor.toLowerCase() !== draft.primaryColor.toLowerCase()
  ));
  const valid = Boolean(draft
    && draft.botName.trim().length > 0
    && draft.botName.trim().length <= 100
    && draft.welcomeMessage.trim().length <= 500
    && isHex(draft.primaryColor));
  const previewColor = draft && isHex(draft.primaryColor) ? draft.primaryColor : saved?.primaryColor ?? FALLBACK_COLOR;
  const foreground = previewTextColor(previewColor);
  const previewCopy = PREVIEW_COPY[previewLanguage];
  const previewWelcome = previewLanguage === "en" && draft?.welcomeMessage ? draft.welcomeMessage : previewCopy.welcome;
  const snippet = embed ? '<script src="' + embed.scriptUrl + '"></script>' : "";

  function reloadSettings() {
    setSettingsLoading(true);
    setSettingsError(null);
    setSettingsRevision((value) => value + 1);
  }
  function reloadEmbed() {
    setEmbedLoading(true);
    setEmbedError(null);
    setDelivery("idle");
    setDeliveryMessage("");
    setEmbedRevision((value) => value + 1);
  }

  async function save() {
    if (!draft || !canEdit || !valid || !dirty || saving) return;
    const payload = {
      botName: draft.botName.trim(),
      welcomeMessage: draft.welcomeMessage.trim(),
      primaryColor: draft.primaryColor.toUpperCase(),
    };
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch("/api/widget/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(response, body, "Widget settings could not be saved."));
      setSaved(payload);
      setDraft(payload);
      setDelivery("idle");
      setDeliveryMessage("");
      setFeedback("Widget appearance saved.");
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Widget settings could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback(label + " copied.");
    } catch {
      setFeedback("Clipboard unavailable. Select and copy the " + label.toLowerCase() + " manually.");
    }
  }

  async function checkDelivery() {
    if (!embed || delivery === "checking") return;
    setDelivery("checking");
    setDeliveryMessage("");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const [script, config] = await Promise.all([
        fetch("/widget.js", { cache: "no-store", signal: controller.signal }),
        fetch("/api/widget/config?key=" + encodeURIComponent(embed.publicKey), { cache: "no-store", signal: controller.signal }),
      ]);
      const configBody: unknown = await config.json().catch(() => null);
      const contentType = script.headers.get("content-type") ?? "";
      if (!script.ok || !/javascript|ecmascript/i.test(contentType) || !config.ok
        || !configBody || typeof configBody !== "object"
        || !("workspaceId" in configBody) || typeof configBody.workspaceId !== "string") {
        throw new Error("The script or workspace configuration did not respond correctly.");
      }
      setDelivery("reachable");
      setDeliveryMessage("Script and workspace configuration responded on this dashboard deployment.");
    } catch (cause) {
      setDelivery("failed");
      setDeliveryMessage(cause instanceof Error && cause.name !== "AbortError"
        ? cause.message
        : "The delivery check timed out. Try again.");
    } finally {
      window.clearTimeout(timeout);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div>
          <PageEyebrow>Deploy</PageEyebrow>
          <h1>Chat widget</h1>
          <p>Shape the visitor experience, preview the design, and install the website embed.</p>
        </div>
        <Link href="/studio/test-lab" className="button buttonSecondary">Open Test Lab <Icon name="arrow" size={16} /></Link>
      </header>

      <section className={styles.statusStrip} aria-label="Widget deployment status">
        <div><span>Appearance</span><strong>{settingsLoading ? "Loading" : settingsError ? "Unavailable" : !canEdit ? "View only" : dirty ? "Unsaved changes" : "Saved"}</strong></div>
        <div><span>Embed code</span><strong>{embedLoading ? "Loading" : embedError ? "Unavailable" : "Ready to copy"}</strong></div>
        <div><span>Delivery on this deployment</span><strong>{delivery === "reachable" ? "Reachable" : delivery === "failed" ? "Needs attention" : delivery === "checking" ? "Checking" : "Not checked"}</strong></div>
      </section>

      <div className={styles.mainGrid}>
        <section className={styles.panel} aria-labelledby="appearance-heading">
          <div className={styles.panelHeading}><div><span className={styles.eyebrow}>01 · Appearance</span><h2 id="appearance-heading">Widget settings</h2></div><span className={styles.panelMeta}>Website channel</span></div>
          {settingsLoading ? <div className={styles.panelState} role="status">Loading widget settings…</div> : settingsError ? (
            <div className={styles.panelState} role="alert"><strong>Settings unavailable</strong><span>{settingsError}</span><button type="button" onClick={reloadSettings}>Retry</button></div>
          ) : draft && (
            <>
              <div className={styles.fields}>
                <div className={styles.field}>
                  <label htmlFor="widget-name">Chat header name</label>
                  <input id="widget-name" type="text" maxLength={100} value={draft.botName} disabled={!canEdit} onChange={(event) => setDraft({ ...draft, botName: event.target.value })} />
                  <small>{draft.botName.length}/100 characters</small>
                </div>
                <div className={styles.field}>
                  <label htmlFor="widget-welcome">Welcome message</label>
                  <textarea id="widget-welcome" rows={3} maxLength={500} value={draft.welcomeMessage} disabled={!canEdit} onChange={(event) => setDraft({ ...draft, welcomeMessage: event.target.value })} />
                  <small>{draft.welcomeMessage.length}/500 characters</small>
                </div>
                <div className={styles.field}>
                  <label htmlFor="widget-color">Theme color</label>
                  <div className={styles.colorInputs}>
                    <input id="widget-color" type="color" value={previewColor} disabled={!canEdit} onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })} aria-label="Pick theme color" />
                    <input id="widget-hex" type="text" inputMode="text" value={draft.primaryColor} disabled={!canEdit} maxLength={7} onChange={(event) => setDraft({ ...draft, primaryColor: event.target.value })} aria-label="Theme color hex code" aria-invalid={!isHex(draft.primaryColor)} />
                  </div>
                  <div className={styles.swatches} role="group" aria-label="Theme color presets">
                    {COLORS.map((color) => <button key={color} type="button" aria-label={"Choose " + color + " theme color"} aria-pressed={draft.primaryColor.toLowerCase() === color.toLowerCase()} disabled={!canEdit} onClick={() => setDraft({ ...draft, primaryColor: color })} style={{ backgroundColor: color }} />)}
                  </div>
                  {!isHex(draft.primaryColor) && <small className={styles.invalid}>Use a six-digit hex color such as #1A1A2E.</small>}
                </div>
              </div>
              {saveError && <p className={styles.error} role="alert">{saveError}</p>}
              <div className={styles.editorFooter}>
                <span>{!canEdit ? "Workspace administrators can edit widget appearance." : dirty ? "Draft changes have not been published." : "Current saved appearance."}</span>
                {canEdit && <div>
                  <button type="button" className="button buttonSecondary" disabled={!dirty || saving} onClick={() => { setDraft(saved); setSaveError(null); }}>Reset</button>
                  <button type="button" className="button buttonPrimary" disabled={!dirty || !valid || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save changes"}</button>
                </div>}
              </div>
            </>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="preview-heading">
          <div className={styles.panelHeading}><div><span className={styles.eyebrow}>02 · Preview</span><h2 id="preview-heading">Draft appearance</h2></div></div>
          <div className={styles.previewToolbar}>
            <div className={styles.previewControls}>
              <div className={styles.deviceSwitch} role="group" aria-label="Preview device">
                {(["desktop", "mobile"] as const).map((option) => <button key={option} type="button" className={device === option ? styles.deviceActive : undefined} aria-pressed={device === option} onClick={() => setDevice(option)}>{option === "desktop" ? "Desktop" : "Mobile"}</button>)}
              </div>
              <div className={styles.deviceSwitch} role="group" aria-label="Preview stage">
                {(["lead", "conversation"] as const).map((option) => <button key={option} type="button" className={previewStage === option ? styles.deviceActive : undefined} aria-pressed={previewStage === option} onClick={() => setPreviewStage(option)}>{option === "lead" ? "Lead form" : "Conversation"}</button>)}
              </div>
              <div className={styles.deviceSwitch} role="group" aria-label="Preview language">
                {PREVIEW_LANGUAGES.map((option) => <button key={option.value} type="button" lang={option.value} className={previewLanguage === option.value ? styles.deviceActive : undefined} aria-pressed={previewLanguage === option.value} onClick={() => setPreviewLanguage(option.value)}>{option.label}</button>)}
              </div>
            </div>
            <span>Visual preview · No details submitted</span>
          </div>
          <div className={styles.previewStage}>
            <div className={device === "mobile" ? styles.mobileFrame : styles.desktopFrame}>
              <div className={styles.mockHeader}><span className={styles.mockMark}><Image src="/brand/aureum-mark-512.webp" alt="" width={32} height={32} /></span><span>Aureum Mall & Residences</span><span className={styles.mockMenu} /></div>
              <div className={styles.mockBody}><span /><span /><span /></div>
              <div className={styles.chatPreview} lang={previewLanguage} dir={previewLanguage === "ur" ? "rtl" : "ltr"}>
                <div className={styles.chatHeader} style={{ backgroundColor: previewColor, color: foreground }}>
                  <span className={styles.chatAvatar}><Image src="/brand/aureum-mark-512.webp" alt="" width={32} height={32} /></span>
                  <div><strong>{draft?.botName || "Aureum Assistant"}</strong><small>{previewCopy.status}</small></div>
                  <span className={styles.previewClose} aria-hidden="true">×</span>
                </div>
                <div className={styles.chatLanguage}><span>{previewCopy.language}</span><strong>{PREVIEW_LANGUAGES.find((option) => option.value === previewLanguage)?.label}</strong></div>
                <div className={styles.chatBody}>
                  {previewStage === "lead" ? (
                    <div className={styles.leadPreview}>
                      <span className={styles.leadEyebrow}>AUREUM MALL & RESIDENCES</span>
                      <strong>{previewCopy.title}</strong>
                      <p>{previewLanguage === "en" && draft?.welcomeMessage ? draft.welcomeMessage : previewCopy.intro}</p>
                      <span className={styles.leadField}>{previewCopy.name} <small>{previewCopy.fullName}</small></span>
                      <span className={styles.leadField}>{previewCopy.phone} <small dir="ltr">03xxxxxxxxx</small></span>
                      <span className={styles.leadField}>{previewCopy.email} <em>{previewCopy.optional}</em><small dir="ltr">you@example.com</small></span>
                      <span className={styles.leadConsent}><span aria-hidden="true" />{previewCopy.consent}</span>
                      <span className={styles.leadButton} style={{ backgroundColor: previewColor, color: foreground }}>{previewCopy.start} <span aria-hidden="true">→</span></span>
                    </div>
                  ) : (
                    <>
                      <span className={styles.previewCaption}>{previewCopy.after}</span>
                      <p>{previewWelcome}</p>
                    </>
                  )}
                </div>
                {previewStage === "conversation" && <div className={styles.chatComposer}><span>{previewCopy.composer}</span><span aria-hidden="true">➤</span></div>}
              </div>
            </div>
          </div>
          <p className={styles.previewNote}>This preview reflects your draft. Use <Link href="/studio/test-lab">Test Lab</Link> to test answers without creating customer conversations.</p>
        </section>
      </div>

      <section className={styles.panel} aria-labelledby="install-heading">
        <div className={styles.panelHeading}><div><span className={styles.eyebrow}>03 · Installation</span><h2 id="install-heading">Website embed</h2></div><span className={styles.panelMeta}>Public identifier</span></div>
        {embedLoading ? <div className={styles.panelState} role="status">Loading embed code…</div> : embedError ? (
          <div className={styles.panelState} role="alert"><strong>Embed unavailable</strong><span>{embedError}</span><button type="button" onClick={reloadEmbed}>Retry</button></div>
        ) : embed && (
          <div className={styles.installGrid}>
            <div className={styles.embedDetails}>
              <div className={styles.installHeading}><div><strong>Copy the script tag</strong><span>Place it before the closing body tag on your website.</span></div><button type="button" onClick={() => void copy(snippet, "Embed code")}>Copy code</button></div>
              <pre className={styles.codeBlock}><code>{snippet}</code></pre>
              <div className={styles.keyRow}><div><strong>Workspace public key</strong><code>{embed.publicKey}</code></div><button type="button" onClick={() => void copy(embed.publicKey, "Public key")}>Copy key</button></div>
            </div>
            <div className={styles.deliveryPanel}>
              <span className={styles.eyebrow}>Delivery check</span>
              <h3>Check this deployment</h3>
              <strong className={styles.installUnknown}>Website installation: not verified</strong>
              <p>Confirm the widget script and workspace configuration respond here. This does not check whether the script is installed on your website.</p>
              <button type="button" className="button buttonSecondary" disabled={delivery === "checking"} onClick={() => void checkDelivery()}>{delivery === "checking" ? "Checking…" : "Check delivery"}</button>
              {deliveryMessage && <div className={delivery === "reachable" ? styles.deliverySuccess : styles.error} role="status">{deliveryMessage}</div>}
            </div>
          </div>
        )}
      </section>
      <p className={styles.footerNote}>After saving, visitors may need to reload the embedded page before appearance changes show. The public key identifies your workspace; keep provider credentials in server settings.</p>
      <div className={styles.feedback} role="status" aria-live="polite">{feedback}</div>
    </div>
  );
}
