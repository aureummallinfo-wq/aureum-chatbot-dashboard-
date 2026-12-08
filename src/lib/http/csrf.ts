const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function verifyCsrf(request: Request): boolean {
  if (SAFE_METHODS.has(request.method)) return true;

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite === "same-origin" || fetchSite === "none") return true;

  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }

  return !origin;
}

export class CsrfError extends Error {
  constructor() {
    super("Cross-site request blocked.");
    this.name = "CsrfError";
  }
}

export function assertCsrf(request: Request) {
  if (!verifyCsrf(request)) throw new CsrfError();
}

