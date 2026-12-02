# Goal 01 — Customer-Safe Aureum Knowledge

**Status:** Ready for QA  
**Candidate release:** `aureum-kb-v1`  
**Canonical data:** `src/knowledge/releases/aureum-kb-v1.json`  
**Runtime validation:** `src/lib/knowledge/schema.ts`  
**Retrieval boundary:** `src/lib/knowledge/release.ts`

## Implemented

- Stable fact IDs, topics, owners, authority, sources, effective dates, optional expiry dates, tags, and customer wording.
- Approved English, Roman Urdu, and Urdu wording for every public fact in the first safe release.
- Automatic removal of expired facts from public retrieval.
- Starting-price qualifiers and dated expiry for all six public price baselines.
- Separate conflict records for project area, apartment totals, office totals, Hotel scope, and unsupported LDA/separate NOC wording.
- Customer-safe fallback wording for every conflict.
- Search helper that returns traceable fact IDs rather than unstructured prose.

## Explicitly excluded from normal answers

- Live unit availability and booking status.
- Final quotations, discounts, guaranteed returns, possession dates, and payment accounts.
- Unit-specific parking allocation.
- Conflicted apartment and office totals.
- Hotel wording under the current public website scope.
- LDA or separate NOC claims without an approved supporting document.

## QA evidence

- Schema validation prevents malformed release records.
- Tests prove fact-ID uniqueness, source traceability, expiry filtering, pricing qualifiers, conflict isolation, legal-claim restriction, and English/Roman Urdu/Urdu retrieval and wording.
- The candidate remains non-production until the authorized Aureum approver changes the immutable release state through the future Goal 11 publish workflow.

