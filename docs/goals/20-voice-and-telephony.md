# Goal 20 — Voice and Telephony Governance

## Outcome

Prepare Aureum voice channels without creating a second AI platform, activating a provider, placing a call, or weakening consent and media-retention boundaries.

## Architecture rule

Voice changes the input and output media only. Every voice adapter must use the same:

- published agent version and runtime pin;
- approved knowledge release and response policy;
- tool permissions and bounded workflow runtime;
- durable conversation and idempotency contract;
- CRM outbox and duplicate-lead policy;
- named-principal access and audit evidence.

## Adapter contract

| Adapter | Intended use | Initial state |
|---|---|---|
| Browser voice | WebRTC session inside the Aureum website | Planned |
| Callback request | Consented CRM task when voice is unavailable or declined | Planned |
| Inbound phone | Provider-routed Aureum test or public number | Planned |
| Outbound follow-up | Explicitly consented follow-up only | Planned |
| SIP gateway | Provider-neutral custom telephony boundary | Planned |

No adapter becomes active from configuration alone. The only pre-production progression is `planned` → `configured` → `nonproduction_ready`. Production activation requires separate release evidence.

## Permanent safety rules

- Recording and transcript storage default to disabled.
- Retention cannot be approved without both legal approval and a versioned spoken disclosure.
- Outbound calls require explicit contact consent; cold automated dialing is prohibited.
- Customers may interrupt AI playback.
- Live human takeover inside the chatbot remains disabled.
- Provider failure offers a callback or ends the interaction safely.
- DTMF must never collect payment credentials.
- Provider secrets, phone numbers, and budget values remain server-side.

## Activation gates

1. Select a provider and Pakistan-compatible number strategy.
2. Configure an HTTPS provider endpoint and server-held credential.
3. Record legal and consent approval.
4. Approve versioned spoken disclosure wording.
5. Assign named non-production test numbers.
6. Approve a bounded non-production call budget.
7. Configure callback fallback routing.
8. Connect approved browser identity for staff controls.
9. Test English, Urdu, and Roman Urdu audio quality.
10. Pass interruption, silence, noise, voicemail, DTMF, disconnect, and provider-failure scenarios.
11. Record component and end-to-end latency percentiles under controlled load.
12. Complete staging security, retention, rollback, and audit evidence.

## Environment contract

All voice variables are server-side and must never use a `NEXT_PUBLIC_` prefix. `VOICE_ENABLED=false`, `VOICE_PROVIDER=unselected`, zero budget, disabled recording, and disabled transcript storage are the safe defaults.

## Local verification

```powershell
npm run typecheck
npm run lint
npm run test:voice
npm test
npm run build
```

Local readiness is design evidence, not permission to make calls or request microphone access.
