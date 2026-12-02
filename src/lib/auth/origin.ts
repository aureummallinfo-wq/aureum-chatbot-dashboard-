export function sameDashboardOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site") {
    return false;
  }
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}
