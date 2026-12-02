# Goal 00 — Product and Data Contract

**Status:** Ready for QA  
**Contract version:** `aureum-platform-contract-2026-11-26.v1`  
**Implementation:** `src/lib/platform/contract.ts`  
**Automated evidence:** `src/lib/platform/contract.test.ts`

## Approved implementation baseline

| Decision | Contract value |
|---|---|
| Platform shape | Five-level central platform with channel, gateway, AI, CRM operations, and governance layers |
| Public reply mode | AI-only; Sales follows up through approved CRM channels |
| Active launch channel | Website chat |
| Planned channels | WhatsApp, Messenger, Instagram |
| Meta Inbox | Private operational view; not an independent response engine |
| Required registration | First name, last name, phone/WhatsApp, interest, explicit versioned consent |
| Optional registration | Email and campaign attribution |
| Initial CRM state | New / Unassigned with server-computed department recommendation |
| Duplicate identity | Normalized phone number; retry must never create a second lead |
| Consent | Versioned acceptance with timestamp and Aureum privacy-policy URL |
| CRM ownership | Leads, assignment, pipeline, Sales tasks, site visits, outcomes |
| Chatbot ownership | Channel identity, consent, sessions, messages, AI decisions, knowledge, outbox, evaluations, audit |

## Routing contract

| Intent | Department recommendation |
|---|---|
| Studio, 1 Bed, 2 Bed, site visit | Residential Sales |
| Commercial shop, office, food court | Commercial Sales |
| Complaint | Customer Care |
| Payment or refund | Accounts Review |
| Other | Concierge |

The browser or external channel may submit an interest, but the central server always computes the department. Client-supplied department values are ignored.

## Retention baseline

| Data class | Period |
|---|---:|
| Lead and conversation records | 24 months after closure |
| Model traces | 90 days |
| Technical logs | 30 days |
| Backups | 35 days |
| Immutable audit records | 7 years |
| Approved deletion propagation | Within 30 days |

The values are centralized in code so privacy or legal approval can update one versioned contract before production without silently changing historical records.

## Acceptance evidence

- GOV-01: the product contract, channels, ownership boundary, retention, and states are versioned in executable code.
- LEAD-01: tests cover optional email, required consent, phone normalization, and stable duplicate identity.
- LEAD-02: tests cover server-side department routing and multi-channel envelopes.
- CRM-01 foundation: ordered, idempotent event envelopes are validated before later CRM synchronization work.

## Remaining QA sign-off

- Business owner approves the contract version.
- CRM owner confirms the field mapping against the deployed CRM.
- Privacy owner confirms retention and consent wording.
- Engineering records the verified commit and environment.

