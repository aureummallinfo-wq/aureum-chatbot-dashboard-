import { ToolDefinitionSchema, TOOL_REGISTRY_VERSION, type ToolDefinition } from "@/lib/tools/contracts";

const commonPolicy = {
  timeoutMs: 3_000,
  concurrencyLimit: 4,
  retry: { maxAttempts: 2, retryOn: ["timeout", "retryable_error"] as const },
  circuit: { failureThreshold: 5, resetAfterMs: 30_000 },
  transcriptVisibility: "summary" as const,
  requiredPermission: "tools.execute",
} as const;

function field(name: string, type: "string" | "number" | "boolean" | "string_array" | "object", required: boolean, description: string) {
  return { name, type, required, description };
}

const definitions = [
  {
    key: "session.validate_context", version: "1.0.0", displayName: "Validate session context",
    description: "Checks channel, language, and consent context before orchestration begins.",
    category: "session", effect: "read", external: false, allowedPhases: ["pre_session"],
    input: [field("channel", "string", true, "Requested conversation channel."), field("language", "string", true, "Requested language mode.")],
    output: [field("valid", "boolean", true, "Whether the bounded session context is valid."), field("consent_state", "string", true, "Sanitized consent state.")],
    outputAllowlist: ["valid", "consent_state"], idempotency: "not_required", consent: "not_required", secretBinding: "none", activation: "local_ready", ...commonPolicy,
  },
  {
    key: "crm.lookup_contact", version: "1.0.0", displayName: "Look up known contact",
    description: "Loads a privacy-minimized known-contact context without returning raw contact coordinates.",
    category: "crm", effect: "read", external: true, allowedPhases: ["pre_session"],
    input: [field("contact_fingerprint", "string", true, "Server-generated contact fingerprint.")],
    output: [field("match_state", "string", true, "Matched, unmatched, or ambiguous state."), field("known_fields", "string_array", true, "Names of fields already known by CRM.")],
    outputAllowlist: ["match_state", "known_fields"], idempotency: "not_required", consent: "contact_required", secretBinding: "server_reference_required", activation: "integration_required", ...commonPolicy,
  },
  {
    key: "inventory.request_availability", version: "1.0.0", displayName: "Request availability",
    description: "Requests current inventory from an approved sales source and never infers availability.",
    category: "inventory", effect: "read", external: true, allowedPhases: ["in_session"],
    input: [field("project_code", "string", true, "Approved internal project code."), field("unit_type", "string", false, "Requested unit type when supplied.")],
    output: [field("availability_state", "string", true, "Authoritative availability disposition."), field("checked_at", "string", true, "Source check timestamp.")],
    outputAllowlist: ["availability_state", "checked_at"], idempotency: "not_required", consent: "not_required", secretBinding: "server_reference_required", activation: "integration_required", ...commonPolicy,
  },
  {
    key: "sales.request_callback", version: "1.0.0", displayName: "Request callback",
    description: "Creates one consented callback task with a preferred contact window and duplicate protection.",
    category: "sales", effect: "write", external: true, allowedPhases: ["in_session", "post_session"],
    input: [field("preferred_window", "string", true, "Customer-approved callback window."), field("consent_version", "string", true, "Recorded contact-consent version.")],
    output: [field("request_state", "string", true, "Accepted, duplicate, or rejected disposition."), field("task_reference", "string", false, "Non-secret sales task reference.")],
    outputAllowlist: ["request_state", "task_reference"], idempotency: "required", consent: "contact_required", secretBinding: "server_reference_required", activation: "integration_required", ...commonPolicy,
  },
  {
    key: "outcome.extract_structured", version: "1.0.0", displayName: "Extract structured outcome",
    description: "Produces the approved structured sales outcome without making an external mutation.",
    category: "outcome", effect: "read", external: false, allowedPhases: ["post_session"],
    input: [field("conversation_reference", "string", true, "Internal conversation reference.")],
    output: [field("outcome", "object", true, "Allowlisted structured outcome fields."), field("completeness", "number", true, "Outcome completeness score.")],
    outputAllowlist: ["outcome", "completeness"], idempotency: "not_required", consent: "not_required", secretBinding: "none", activation: "local_ready", ...commonPolicy,
  },
  {
    key: "crm.create_or_update_lead", version: "1.0.0", displayName: "Synchronize lead outcome",
    description: "Stages an idempotent CRM outbox update for approved qualified-lead fields.",
    category: "crm", effect: "write", external: true, allowedPhases: ["post_session"],
    input: [field("outcome", "object", true, "Validated structured outcome."), field("consent_version", "string", true, "Recorded contact-consent version.")],
    output: [field("delivery_state", "string", true, "Queued, duplicate, or rejected disposition."), field("event_reference", "string", false, "Non-secret outbox event reference.")],
    outputAllowlist: ["delivery_state", "event_reference"], idempotency: "required", consent: "contact_required", secretBinding: "server_reference_required", activation: "integration_required", ...commonPolicy,
  },
  {
    key: "analytics.record_outcome", version: "1.0.0", displayName: "Record analytics outcome",
    description: "Stages a privacy-minimized outcome event for aggregate analytics and quality reporting.",
    category: "analytics", effect: "write", external: true, allowedPhases: ["post_session"],
    input: [field("outcome_code", "string", true, "Approved aggregate outcome code."), field("agent_version", "string", true, "Immutable agent runtime pin.")],
    output: [field("record_state", "string", true, "Queued or duplicate disposition.")],
    outputAllowlist: ["record_state"], idempotency: "required", consent: "not_required", secretBinding: "server_reference_required", activation: "integration_required", ...commonPolicy,
  },
] satisfies unknown[];

export const TOOL_REGISTRY = Object.freeze(definitions.map((definition) => ToolDefinitionSchema.parse(definition)));

export function toolReference(tool: Pick<ToolDefinition, "key" | "version">) {
  return `${tool.key}@${tool.version}`;
}

export function toolByReference(reference: string) {
  return TOOL_REGISTRY.find((tool) => toolReference(tool) === reference) ?? null;
}

export function publicToolCatalog() {
  return {
    registryVersion: TOOL_REGISTRY_VERSION,
    tools: TOOL_REGISTRY.map((tool) => ({
      ref: toolReference(tool), key: tool.key, version: tool.version, displayName: tool.displayName,
      description: tool.description, category: tool.category, effect: tool.effect, external: tool.external,
      allowedPhases: tool.allowedPhases, input: tool.input, output: tool.output,
      outputAllowlist: tool.outputAllowlist, transcriptVisibility: tool.transcriptVisibility,
      timeoutMs: tool.timeoutMs, concurrencyLimit: tool.concurrencyLimit, retry: tool.retry,
      circuit: tool.circuit, idempotency: tool.idempotency, consent: tool.consent,
      secretBinding: tool.secretBinding, activation: tool.activation,
    })),
  };
}

