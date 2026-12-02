# Goal 19 — Conversation Control Room

## Outcome

Provide a governed staff workspace for conversation operations without weakening the existing customer-session or data-separation boundaries.

## Implemented scope

- Add `/conversations` to the primary dashboard navigation.
- Explain the durable registration, protected-session, atomic-sequence, agent-pin, and CRM-outbox path.
- Keep channel state explicit: website active; WhatsApp, Messenger, and Instagram planned.
- Surface policy facts without querying customer rows during server rendering.
- Reserve live operations access for named Studio principals with `conversations.read`.
- Return only conversation identifiers, lifecycle timestamps and counts, immutable agent pins, and CRM delivery state from the protected control endpoint.
- Exclude message content, contact details, raw session tokens, and unrestricted CRM payloads from that endpoint.
- Preserve the 30-minute idle lifecycle, eight-attempt CRM ceiling, 24-month conversation retention, and normalized-phone duplicate-lead rule.

## Authority boundary

| Surface | Authority | Data allowed |
|---|---|---|
| Public registration | Validated consent contract | Registration fields required to create the protected session and CRM event |
| Customer transcript | Hashed session bearer | Ordered transcript for that conversation only |
| Conversation control API | Named Studio principal with `conversations.read` | Privacy-safe operational metadata only |
| `/conversations` activation shell | No browser identity | Sanitized configuration state and static contract facts only |

AI owns public chat replies. CRM owns lead assignment, pipeline state, sales tasks, site visits, and sales outcomes. Sales staff do not reply inside the public chatbot.

## Activation gates

1. Configure and verify the dedicated Chatbot Database identity boundary.
2. Configure the signed HTTPS CRM synchronization receiver.
3. Connect an approved browser identity provider to named Studio principals.
4. Authorize only `super_admin`, `ai_manager`, and `auditor` roles for `conversations.read` under the current role map.
5. Apply staging retention, access-log, and audit evidence.
6. Exercise filtered list and summary reads against non-production staging data.
7. Complete responsive visual review and accessibility evidence.

## Local verification

```powershell
npm run typecheck
npm run lint
npm run test:conversations
npm test
npm run build
```

The local implementation is not production authorization. Until browser identity is connected, the page must continue to show the locked operations state and must not query or embed customer records.
