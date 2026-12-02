# AI Studio Integration Registry

The registry describes how a channel, CRM, AI provider, vector store, or notification destination is connected. It does not store credentials.

| Field | Rule |
|---|---|
| `key` | Stable lowercase integration identifier |
| `endpointOrigin` | Exact HTTPS origin, with no path, query, or fragment |
| `secretRef` | Uppercase server environment-variable name, never the secret value |
| `settings` | Non-secret JSON only, maximum 16 KiB |
| `expectedRevision` | Zero for creation; exact current revision for update |

Keys containing `secret`, `password`, `token`, `authorization`, `apiKey`, or `privateKey` are rejected at any nesting level. Credentials must remain in the approved server-side secret manager and must not appear in audit metadata, logs, Studio responses, backups intended for general review, or release archives.

Changing `secretRef` does not rotate a credential. Rotate in the secret manager, deploy the server environment safely, validate the connection, and retain only the reference name in Studio.
