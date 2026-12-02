const requiredEnvironment = [
  "STAGING_BASE_URL",
  "STAGING_ALLOWED_ORIGIN",
  "STAGING_OPERATIONS_SECRET",
  "STAGING_ROLLBACK_URL",
];

const missing = requiredEnvironment.filter((key) => !process.env[key]?.trim());
if (missing.length) {
  console.error(`Missing staging variables: ${missing.join(", ")}`);
  process.exit(1);
}

function httpsOrigin(name, value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.origin !== value) {
    throw new Error(`${name} must be an HTTPS origin without a path.`);
  }
  return url.origin;
}

const baseUrl = httpsOrigin("STAGING_BASE_URL", process.env.STAGING_BASE_URL.trim());
const allowedOrigin = httpsOrigin("STAGING_ALLOWED_ORIGIN", process.env.STAGING_ALLOWED_ORIGIN.trim());
const rollbackUrl = httpsOrigin("STAGING_ROLLBACK_URL", process.env.STAGING_ROLLBACK_URL.trim());
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();

function protectedHeaders(headers = {}) {
  return bypassSecret ? { ...headers, "x-vercel-protection-bypass": bypassSecret } : headers;
}

const results = [];
async function check(name, operation) {
  try {
    await operation();
    results.push({ name, status: "passed" });
  } catch (error) {
    results.push({ name, status: "failed", reason: error instanceof Error ? error.message : "unknown_error" });
  }
}

function requireStatus(response, expected) {
  if (response.status !== expected) throw new Error(`expected_${expected}_received_${response.status}`);
}

await check("dashboard_and_accessibility", async () => {
  const response = await fetch(baseUrl, { headers: protectedHeaders(), redirect: "error" });
  requireStatus(response, 200);
  const html = await response.text();
  if (!/<html[^>]+lang="en"/i.test(html)) throw new Error("html_language_missing");
  if (!/href="#main-content"/i.test(html) || !/id="main-content"/i.test(html)) {
    throw new Error("skip_navigation_missing");
  }
});

await check("security_headers", async () => {
  const response = await fetch(baseUrl, { headers: protectedHeaders(), redirect: "error" });
  const requiredHeaders = [
    "content-security-policy",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
    "permissions-policy",
    "referrer-policy",
    "strict-transport-security",
    "x-content-type-options",
    "x-frame-options",
  ];
  const absent = requiredHeaders.filter((header) => !response.headers.get(header));
  if (absent.length) throw new Error(`missing_headers_${absent.join("_")}`);
  if (response.headers.get("x-powered-by")) throw new Error("powered_by_header_exposed");
});

await check("public_service_health", async () => {
  const response = await fetch(`${baseUrl}/api/chat`, { headers: protectedHeaders(), redirect: "error" });
  requireStatus(response, 200);
  if (!response.headers.get("cache-control")?.includes("no-store")) throw new Error("cache_control_missing");
  const body = await response.json();
  if (body?.status !== "ready" || !body?.activeChannels?.includes("website")) throw new Error("unexpected_health_payload");
});

await check("internal_auth_boundary", async () => {
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: protectedHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "health check", channel: "website" }),
    redirect: "error",
  });
  requireStatus(response, 401);
});

await check("studio_auth_boundary", async () => {
  const response = await fetch(`${baseUrl}/api/internal/studio/documents`, {
    headers: protectedHeaders(),
    redirect: "error",
  });
  requireStatus(response, 401);
  if (!response.headers.get("cache-control")?.includes("no-store")) throw new Error("cache_control_missing");
});

await check("agent_registry_auth_boundary", async () => {
  const response = await fetch(`${baseUrl}/api/internal/studio/agents`, {
    headers: protectedHeaders(),
    redirect: "error",
  });
  requireStatus(response, 401);
  if (!response.headers.get("cache-control")?.includes("no-store")) throw new Error("cache_control_missing");
});

await check("flow_builder_auth_boundary", async () => {
  const response = await fetch(`${baseUrl}/api/internal/studio/flows`, {
    headers: protectedHeaders(),
    redirect: "error",
  });
  requireStatus(response, 401);
  if (!response.headers.get("cache-control")?.includes("no-store")) throw new Error("cache_control_missing");
});

await check("public_payload_boundary", async () => {
  const response = await fetch(`${baseUrl}/api/conversations`, {
    method: "POST",
    headers: protectedHeaders({ "Content-Type": "text/plain", Origin: allowedOrigin }),
    body: "not-json",
    redirect: "error",
  });
  requireStatus(response, 415);
  if (response.headers.get("access-control-allow-origin") !== allowedOrigin) throw new Error("allowed_origin_not_reflected");
});

await check("cors_preflight", async () => {
  const response = await fetch(`${baseUrl}/api/conversations`, {
    method: "OPTIONS",
    headers: protectedHeaders({
      Origin: allowedOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    }),
    redirect: "error",
  });
  requireStatus(response, 204);
  if (response.headers.get("access-control-allow-origin") !== allowedOrigin) throw new Error("cors_origin_mismatch");
});

await check("release_readiness", async () => {
  const response = await fetch(`${baseUrl}/api/internal/release-readiness`, {
    headers: protectedHeaders({ Authorization: `Bearer ${process.env.STAGING_OPERATIONS_SECRET}` }),
    redirect: "error",
  });
  requireStatus(response, 200);
  const body = await response.json();
  if (body?.ready !== true || body?.components?.database?.ready !== true) throw new Error("readiness_not_ready");
});

await check("central_platform_topology", async () => {
  const response = await fetch(`${baseUrl}/api/internal/platform-topology`, {
    headers: protectedHeaders({ Authorization: `Bearer ${process.env.STAGING_OPERATIONS_SECRET}` }),
    redirect: "error",
  });
  requireStatus(response, 200);
  const body = await response.json();
  if (body?.server?.role !== "central_api_and_control_plane") throw new Error("central_server_role_invalid");
  if (body?.server?.publicBaseUrl !== baseUrl) throw new Error("central_server_origin_mismatch");
  if (body?.database?.purpose !== "chatbot") throw new Error("database_purpose_invalid");
  if (body?.crm?.directDatabaseAccess !== false) throw new Error("crm_database_boundary_invalid");
  if (!body?.channels?.active?.includes("website")) throw new Error("website_channel_not_active");
});

await check("crm_reconciliation_read", async () => {
  const response = await fetch(`${baseUrl}/api/internal/crm-outbox/status`, {
    headers: protectedHeaders({ Authorization: `Bearer ${process.env.STAGING_OPERATIONS_SECRET}` }),
    redirect: "error",
  });
  requireStatus(response, 200);
  const body = await response.json();
  if (typeof body?.summary?.pending !== "number" || typeof body?.summary?.dead !== "number") {
    throw new Error("reconciliation_shape_invalid");
  }
});

await check("operations_status_read", async () => {
  const response = await fetch(`${baseUrl}/api/internal/operations/status`, {
    headers: protectedHeaders({ Authorization: `Bearer ${process.env.STAGING_OPERATIONS_SECRET}` }),
    redirect: "error",
  });
  requireStatus(response, 200);
  const body = await response.json();
  if (!["proceed", "watch", "observe", "hold"].includes(body?.decision)) {
    throw new Error("operations_decision_invalid");
  }
  if (typeof body?.snapshot?.requests?.total !== "number" || !Array.isArray(body?.alerts)) {
    throw new Error("operations_snapshot_invalid");
  }
});

await check("reliability_status_read", async () => {
  const response = await fetch(`${baseUrl}/api/internal/reliability/status`, {
    headers: protectedHeaders({ Authorization: `Bearer ${process.env.STAGING_OPERATIONS_SECRET}` }),
    redirect: "error",
  });
  requireStatus(response, 200);
  const body = await response.json();
  if (body?.available !== true || body?.database?.ready !== true || !["ready", "degraded"].includes(body?.state)) {
    throw new Error("reliability_status_invalid");
  }
  if (body?.performance?.breaches?.some((breach) => breach?.severity === "critical")) {
    throw new Error("critical_performance_budget_breach");
  }
});

await check("active_incidents_read", async () => {
  const response = await fetch(`${baseUrl}/api/internal/operations/incidents?status=active&limit=20`, {
    headers: protectedHeaders({ Authorization: `Bearer ${process.env.STAGING_OPERATIONS_SECRET}` }),
    redirect: "error",
  });
  requireStatus(response, 200);
  const body = await response.json();
  if (!Array.isArray(body?.incidents)) throw new Error("incident_list_invalid");
});

await check("rollback_target_reachable", async () => {
  const response = await fetch(rollbackUrl, { headers: protectedHeaders(), redirect: "error" });
  if (response.status < 200 || response.status >= 400) throw new Error(`rollback_target_status_${response.status}`);
});

const failed = results.filter((result) => result.status === "failed");
console.log(JSON.stringify({
  suite: "aureum-staging-smoke-2026-11-30.v7",
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  gatePassed: failed.length === 0,
  results,
}, null, 2));
process.exitCode = failed.length ? 1 : 0;
