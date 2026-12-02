# AI Studio RBAC

Every request resolves one active, named principal before permission evaluation. Missing, expired, revoked, disabled, or unauthorized credentials fail closed.

| Role | Documents | Releases | Integrations | Audit | Principals |
|---|---|---|---|---|---|
| `super_admin` | Read/write | Read/create/approve/publish | Read/write | Read | Manage |
| `ai_manager` | Read/write | Read/create/publish | Read | Read | None |
| `content_editor` | Read/write | Read/create | None | None | None |
| `release_approver` | Read | Read/approve | None | Read | None |
| `integration_manager` | None | None | Read/write | Read | None |
| `auditor` | Read | Read | Read | Read | None |

## Separation of duties

- Content editors create release candidates but cannot approve them.
- Release approvers approve but cannot publish.
- AI managers may publish an independently approved release but cannot approve it.
- The database also rejects an approval when `approved_by` equals `created_by`, including when one person has multiple permissions.
- Super administrators are reserved for bootstrap and recovery. Routine work should use the narrowest role.

Role checks exist both at the HTTP authorization boundary and in the service layer. Direct database access is not an administrator workflow; the runtime role is used only by the central service.
