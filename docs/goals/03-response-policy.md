# Goal 03 - Versioned Response Policy

**Status:** Ready for QA  
**Policy version:** `aureum-response-policy-2026-11-26.v1`  
**Implementation:** `src/lib/policy/response.ts`  
**Automated evidence:** `src/lib/policy/response.test.ts`

## Implemented contract

- Warm, concise, answer-first replies without robotic “As an AI” filler.
- English, Urdu, and Roman Urdu language selection.
- A maximum of one optional follow-up question.
- Structured replies carrying policy version, knowledge release, fact IDs, conflicts, restrictions, required human confirmation, lead action, and safety flags.
- Approved facts are the only path to a normal grounded answer.
- Conflicted project information and unsupported legal claims require human confirmation.
- Live availability, final price or discount, payment details, investment returns, possession dates, and unit-specific parking remain restricted.
- Site visits may be offered as a request but cannot be confirmed without staff confirmation.

## Customer-safe outcomes

| Retrieval outcome | Reply behavior |
|---|---|
| Approved fact | Answer directly using approved release wording and retain fact IDs |
| Restricted request | Explain the boundary, mark human confirmation, and recommend the approved team route |
| Conflicted information | Do not choose a source value; state that confirmation is required |
| No match | Ask one scoped clarification without inventing an answer |

## Acceptance evidence

- Tests cover English, Urdu, and Roman Urdu detection.
- Factual answers use approved language-specific knowledge wording rather than translating or falling back to English at response time.
- Starting-price answers preserve their approved qualifier and fact trace.
- Discount, payment-account, and unsupported LDA/NOC questions cannot become ordinary answers.
- The response validator rejects AI filler and multi-question follow-ups.
- The one-question validator recognizes both `?` and the Urdu question mark `؟`.
- The caller can suppress a follow-up offer when the conversation context already contains one.

## Remaining QA sign-off

- Business owner approves the tone and escalation wording.
- CRM owner confirms the lead-action mapping for Sales, Customer Care, and Accounts Review.
- Engineering runs typecheck, tests, lint, and build after dependencies are available.
