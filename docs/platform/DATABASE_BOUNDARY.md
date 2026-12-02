# Chatbot Database Boundary

## Mandatory separation

`CHATBOT_DATABASE_URL` must identify a dedicated Chatbot Database. The central runtime must never receive a CRM database credential. `CRM_DATABASE_URL` is explicitly rejected by configuration and topology validation.

The database identity row proves all of the following before application SQL executes:

- platform ID is `aureum-chatbot-central`;
- database purpose is `chatbot`;
- database instance UUID matches `CHATBOT_DATABASE_INSTANCE_ID`;
- database environment matches the deployed server environment;
- URL database name, stored name, and connected database name are identical;
- connected PostgreSQL role matches `CHATBOT_DATABASE_RUNTIME_ROLE`;
- schema version is at least 5.

Any mismatch fails closed. Error responses and logs expose only the mismatch code, never a URL, password, token, hostname, or connection string.

## Credential separation

| Credential | Where it may exist | Capability |
|---|---|---|
| Migration-owner URL | Authorized administrator shell or protected CI migration job only | Apply reviewed schema migrations and grants |
| Runtime URL | Central server environment only | Approved DML, function execution, identity read |
| CRM sync secret | Central server and CRM receiver only | HMAC verification for HTTPS event delivery |
| CRM database URL | CRM deployment only | Never available to chatbot code or environment |

Do not store the migration-owner URL in Vercel project variables, `.env.example`, Git, build logs, screenshots, or Library checkpoints.

## Bootstrap order

1. Provision a new PostgreSQL database for the intended environment. Use a distinct database per development, staging, and production environment.
2. Record the provider project, branch/database, region, retention tier, and owner.
3. Apply migrations 0001-0005 with the migration owner after verifying checksums.
4. In a temporary administrator shell, set `CHATBOT_MIGRATION_DATABASE_URL`, `CHATBOT_DATABASE_NAME`, `CHATBOT_DATABASE_ENVIRONMENT`, and `CHATBOT_DATABASE_RUNTIME_ROLE`.
5. Run `npm run db:configure`. It requires the explicit confirmation flag embedded in the package script and returns the non-secret database instance UUID.
6. Create the login role separately with a generated secret. Apply `runtime-role-template.sql` as the migration owner.
7. Store the runtime connection URL and returned instance UUID in the central-server environment. Remove the migration-owner URL from the shell.
8. Run `npm run db:verify` with the runtime credential. It performs read-only identity, role, schema, and table checks.

## Prohibited operations

- Do not apply chatbot migrations to the CRM database.
- Do not grant the runtime role table ownership, `CREATE`, role administration, or migration permissions.
- Do not reuse one database instance for staging and production.
- Do not copy CRM tables into the Chatbot Database.
- Do not bypass identity verification to recover from a mismatch; correct the environment or database target.
