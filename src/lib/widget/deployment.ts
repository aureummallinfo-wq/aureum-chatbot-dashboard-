import "server-only";

const DEFAULT_WIDGET_ORIGIN = "https://aureum-chatbot-dashboard.vercel.app";

export function canonicalWidgetOrigin(environment: NodeJS.ProcessEnv = process.env): string {
  const candidate = environment.CHATBOT_PUBLIC_BASE_URL?.trim();
  if (!candidate) return DEFAULT_WIDGET_ORIGIN;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      return DEFAULT_WIDGET_ORIGIN;
    }
    if (url.hostname.startsWith("aureum-chatbot-dashboard-") && url.hostname.endsWith(".vercel.app")) {
      return DEFAULT_WIDGET_ORIGIN;
    }
    return url.origin;
  } catch {
    return DEFAULT_WIDGET_ORIGIN;
  }
}

export function widgetScriptUrl(publicKey: string, environment: NodeJS.ProcessEnv = process.env): string {
  return canonicalWidgetOrigin(environment) + "/widget.js?key=" + encodeURIComponent(publicKey);
}


