# Aureum white-label architecture with Dify 1.20.0

## Decision

The public and staff-facing product remains the distinct Aureum Next.js dashboard and website widget. Dify runs as a private, single-workspace orchestration, workflow, and RAG engine behind Aureum's server.

This is the compliant white-label pattern for the pinned Community Edition. `dify-v1.20.0/LICENSE` permits commercial backend use, but lines 10-11 prohibit removing or modifying branding in Dify's own `web/` frontend. The internal Dify console therefore remains unmodified and is not the Aureum customer experience.

## Runtime topology

| Surface | Binding | Audience | Responsibility |
| --- | --- | --- | --- |
| Aureum dashboard | `127.0.0.1:3000` locally | Aureum staff | Branded UI, roles, approvals, audit, knowledge governance, testing, analytics |
| Aureum website widget | Public website | Prospects | Registration, consent, chat, CRM lead intake |
| Dify nginx/API | `127.0.0.1:3100` locally | Aureum server only | Published chat apps, workflows, retrieval, model and tool orchestration |
| Dify console | Same private `:3100` origin | Restricted administrators | Internal engine authoring and setup with Dify branding intact |
| Aureum CRM sync | Server-to-server | Aureum services | Unassigned lead creation, delivery retries, status and audit |

Only Aureum is exposed publicly. Production Dify traffic must stay on a private network or loopback interface and must not be forwarded directly to browsers.

## Credential boundary

The following values are server-only:

- `DIFY_INTERNAL_BASE_URL`
- `DIFY_AUREUM_APP_API_KEY`
- `DIFY_KNOWLEDGE_API_KEY`
- `DIFY_AUREUM_DATASET_ID`

They must never use a `NEXT_PUBLIC_` prefix, appear in React props, be returned by an API, or be stored in browser storage. Browsers authenticate to Aureum; the Aureum server adds the Dify bearer token.

Use a pseudonymous stable conversation identifier when calling Dify. Do not send a prospect's email address or phone number as Dify's `user` value.

## Authority boundaries

Aureum remains authoritative for:

- registration and consent;
- lead completeness and CRM delivery;
- approved facts and response policy;
- named roles, version approvals, release gates, and audit evidence;
- channel activation and deployment identity;
- customer-visible branding and interaction design.

Dify is authoritative only for the execution of its published app, workflow, retrieval, model, and tool configuration.

## Grounded Test Lab adapter

The local Test Lab can exercise the private engine without moving Aureum's grounding or safety authority into Dify. Aureum retrieves the approved facts and produces a deterministic draft first. Its server then sends Dify only:

- the customer question as `query`;
- `language`;
- `approved_facts`, serialized from the approved fact identifiers and wording;
- `draft`, serialized from the deterministic message and nullable follow-up;
- a fresh pseudonymous `user` value in the form `aureum:test-lab:<UUID>` for every request.

No prospect email address, phone number, bearer token, browser credential, or unrestricted knowledge payload is included. `DIFY_AUREUM_APP_API_KEY` is read only by the Aureum server.

The published Dify chat app must answer with a single JSON object and no prose, Markdown commentary, or additional properties:

```json
{"message":"...","followUp":null}
```

`message` must contain 2-700 characters. `followUp` is either `null` or a 2-180 character string. One plain JSON object or one JSON-fenced object is accepted; oversized, malformed, paused, or schema-invalid output is rejected. The accepted object must reproduce Aureum's deterministic `draft` exactly after Unicode and whitespace normalization. Added, removed, or paraphrased wording and any follow-up change are rejected, including invented claims that contain no new number. An engine error or any rejected output never becomes the customer answer: the request completes with the deterministic safety fallback.

The visible Test Lab transcript is tab-local presentation state. A private-engine request can still be retained by Dify under the administrator's configured retention policy. Aureum sends no prospect email address or phone number, creates a fresh pseudonymous user for every request, and does not reuse a Dify conversation ID.

The server transport holds the timeout through response consumption, caps upstream bodies at 128 KiB, and admits at most eight concurrent private-engine requests per process. Oversized, timed-out, saturated, or invalid responses fail closed into the deterministic fallback.

The response mode describes the attempted path, while the provider/model metadata describes the answer that was actually accepted:

| Mode | Condition | Expected behavior |
| --- | --- | --- |
| `local_simulation` | `DIFY_ENABLED=false` | The deterministic answer service responds; Dify is not called. |
| `private_engine` | `DIFY_ENABLED=true` | Aureum attempts Dify and accepts only valid, grounded output; otherwise it identifies and returns the deterministic fallback. |

## Activation prerequisites

Keep `DIFY_ENABLED=false` until all of the following are true:

1. Docker and Docker Compose are installed and the private Dify stack is healthy.
2. Dify 1.20.0 is bound only to the intended private interface (`127.0.0.1:3100` for local development).
3. A single-workspace Dify chat app is published with instructions to emit the exact Test Lab JSON contract above.
4. `DIFY_INTERNAL_BASE_URL` is configured as the supported Service API base and ends in `/v1`.
5. `DIFY_AUREUM_APP_API_KEY` is configured in the Aureum server environment; it is absent from all `NEXT_PUBLIC_*` variables and browser bundles.
6. `/studio/engine` passes the authenticated Service API `/parameters` readiness probe and reports only sanitized endpoint/status metadata.
7. `/studio/test-lab` succeeds in both the exact-draft accepted-engine and deterministic-fallback cases.

The optional knowledge credentials, `DIFY_KNOWLEDGE_API_KEY` and `DIFY_AUREUM_DATASET_ID`, must be configured together. Production uses HTTPS and a private network; development HTTP is permitted only for a loopback Dify endpoint.

## Screen rollout

1. **Engine status** - private endpoint availability, single-workspace state, credential readiness, and version.
2. **Test Lab** - server-proxied chat with conversation ID, latency, citations, workflow run ID, and Aureum policy validation.
3. **Knowledge** - dataset documents, indexing state, segments, and retrieval tests.
4. **Overview and analytics** - workflow outcomes, failures, feedback, latency, and CRM outbox status.
5. **Deployments** - Aureum approval records mapped to the active Dify app or workflow version.

Agents and Flows remain Aureum governance views. Dify's supported Service API is used for runtime operations; private console APIs are not treated as a stable integration contract.

## License boundary

- Do not remove, replace, or hide Dify branding inside Dify's own frontend.
- Do not copy Dify's patented interactive design into the Aureum UI.
- Do not operate multiple Dify workspaces as customer tenants without written authorization from Dify.
- If the actual Dify console must display Aureum branding, obtain a separate written commercial license before making that change.
