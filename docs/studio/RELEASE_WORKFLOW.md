# AI Studio Release Workflow

## State flow

1. An editor saves a document with `expectedRevision`. New documents require zero; updates require the exact current revision.
2. The service canonicalizes the JSON content, calculates SHA-256, and inserts an immutable revision plus audit entry atomically.
3. A release creator snapshots the exact current revision, content, and checksum into a uniquely versioned `pending_approval` release.
4. A different principal with `releases.approve` approves it. The application and database both prohibit self-approval.
5. A principal with `releases.publish` publishes only if the release is approved and its revision is still current.

If another edit advances the document, the older release cannot be published. Create and approve a new release for the new revision. Conflicts return HTTP 409 and must be reviewed; clients must never retry by silently replacing `expectedRevision`.

Revisions, approval decisions, release snapshots, and audit records are durable evidence. They are not updated or deleted during ordinary operation.
