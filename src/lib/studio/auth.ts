import { createHash } from "node:crypto";
import {
  roleHasPermission,
  type StudioPermission,
  type StudioPrincipal,
  type StudioStore,
} from "@/lib/studio/contracts";

export class StudioAuthorizationError extends Error {
  constructor(readonly status: 401 | 403, readonly code: string) {
    super(status === 401 ? "Studio authentication is required." : "The actor is not permitted to perform this action.");
    this.name = "StudioAuthorizationError";
  }
}

export function hashStudioApiKey(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
}

export async function authenticateStudioRequest(
  request: Request,
  permission: StudioPermission,
  store: Pick<StudioStore, "principalByKeyHash">,
): Promise<StudioPrincipal> {
  const token = bearerToken(request);
  if (!/^aureum_admin_[A-Za-z0-9_-]{32,256}$/.test(token)) {
    throw new StudioAuthorizationError(401, "studio_auth_required");
  }
  const principal = await store.principalByKeyHash(hashStudioApiKey(token));
  if (!principal || principal.status !== "active") {
    throw new StudioAuthorizationError(401, "studio_auth_invalid");
  }
  if (!roleHasPermission(principal.role, permission)) {
    throw new StudioAuthorizationError(403, "studio_permission_denied");
  }
  return principal;
}
