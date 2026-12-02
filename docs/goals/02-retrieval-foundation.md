# Goal 02 - Retrieval Foundation

**Status:** In progress — local foundation verified; managed vector store blocked on credential and budget approval  
**Knowledge release:** `aureum-kb-v1`

## Implemented

- Approved-and-effective fact filtering with expiry enforcement.
- Deterministic English, Urdu, and Roman Urdu intent aliases.
- Conflict routing for unresolved project totals, office layouts, Hotel scope, and LDA/NOC claims.
- Restricted routing for live availability, final quotes and discounts, payment accounts, ROI promises, possession dates, and parking allocation.
- Trace output containing release ID, fact IDs, conflict IDs, restriction ID, timestamp, and a non-raw query fingerprint.
- Golden evaluation set covering facts, multilingual paraphrases, conflict questions, restricted questions, and unknown questions.
- Candidate managed-vector-store manifest and rollback procedure.

## Verified locally

- The reviewed factual suite meets the 95% retrieval threshold.
- Expired starting-price facts are not returned.
- Restricted and conflicted prompts cannot fall through to normal factual retrieval.
- Every retrieval result records the knowledge release and supporting identifiers.

## Remaining gate

An owned OpenAI vector store cannot be provisioned safely until the server-side OpenAI project credential, ownership, budget, and deployment environment are approved. The manifest is ready to accept the resulting store ID without changing website code.

