# Chatbot Database Backup and Restore

## Policy

- Retain recoverable Chatbot Database backups for at least 35 days, matching the platform retention contract.
- Enable provider point-in-time recovery when the selected plan supports it.
- Produce an encrypted logical backup before schema changes and at least daily during controlled production traffic.
- Store backups in an approved private destination outside the application repository and public web storage.
- Never include the CRM database in a chatbot backup job.

## Logical backup

Run from an authorized administrator environment with the migration-owner or dedicated backup credential. Resolve the exact database target first.

```powershell
$backupFile = "aureum_chatbot_$($env:CHATBOT_DATABASE_ENVIRONMENT)_$(Get-Date -Format 'yyyyMMdd_HHmmss').dump"
pg_dump --format=custom --no-owner --no-privileges `
  --file $backupFile `
  $env:CHATBOT_MIGRATION_DATABASE_URL
Get-FileHash -Algorithm SHA256 -LiteralPath $backupFile
```

Do not print the connection URL. Encrypt and transfer the dump through the approved backup process, then remove the local working copy according to policy.

## Isolated restore drill

1. Provision an empty, isolated restore-test database. Never restore over staging, production, or CRM.
2. Verify its hostname and database name independently.
3. Restore with `pg_restore --clean --if-exists --no-owner --no-privileges` only against the confirmed restore-test target.
4. Connect with a temporary validation role and check identity, row counts, required tables, ordered transcripts, outbox states, and incident history.
5. Do not deploy the application or scheduled workers against the restore target; keep CRM sync credentials absent so restored outbox events cannot be delivered.
6. Record backup timestamp, checksum, restore duration, validation results, reviewer, and deletion time for the restore-test database.
7. Delete the isolated restore target through the provider after evidence is approved.

## Recovery decision

Use application rollback for code regressions. Use database point-in-time recovery or restore only for confirmed database loss/corruption with an authorized incident owner. Additive migrations 0001-0005 should not be reversed during an application rollback. Studio document revisions, approval decisions, release snapshots, and audit rows remain governance evidence after an application rollback.
