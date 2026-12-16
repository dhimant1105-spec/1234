# Architecture notes — local prototype

## Logical data model

| Record | Fields in this prototype | Scope |
|---|---|---|
| Company | `id`, `name`, `code` (establishment code), `logo` (small data URL), `active`, `createdAt` | Global owner directory in localStorage |
| User | `id`, `username`, `salt`, `passwordHash`, `role`, `companyIds`, `active`, `forceChange` | Global owner directory in localStorage |
| Membership | `user.companyIds[]` | Company assignment; roles are Admin 1 / Admin 2 / View |
| Financial year | `pf_fy_<companyId>` | Company-specific localStorage value; wage-month inputs are bounded to Apr–Mar |
| Employee/wage/ECR/settings | Existing application schema: employee master, wages by month/type, settings, filing status/TRRN, rejected rows | One IndexedDB database per company ID |
| Audit event | `at`, `username`, `role`, `companyId`, `action`, `detail` | Local owner audit list in localStorage |

## Browser-only flow

1. `login.html` bootstraps the first Admin 1 account if no owner exists.
2. Passwords are salted and SHA-256 digested with Web Crypto; the digest is stored locally. This is not a substitute for a server-side password hashing scheme.
3. Admin 1 enters `owner.html`; Admin 2 / View users are assigned to a company and enter `index.html`.
4. Company operations use IndexedDB database `pfEcrAutomation_<companyId>`. A separate database name is a logical client-side partition, not a security boundary.
5. Financial year is stored per company and the wage-month controls are bounded to April–March.
6. Local audit events are recorded for sign-in, owner management actions, page views, and successful data saves.

## Intended production data model

For a secure production implementation, move these entities to a trusted backend:
- `companies(id, name, establishment_code, logo_object_key, status, created_at)`
- `users(id, email, password_auth_provider_id, status, created_at)`
- `company_memberships(user_id, company_id, role, created_by, created_at)` with role constrained to `ADMIN2` or `VIEW`; the platform owner is a separately protected platform role.
- `financial_years(id, company_id, label, start_date, end_date, status)`
- `employees(id, company_id, employee_code, uan, ...)` with unique constraints scoped to company.
- `wage_batches(id, company_id, financial_year_id, wage_month, wage_type, status, ...)`
- `wage_lines(id, company_id, batch_id, employee_id, ...)`
- `ecr_filings(id, company_id, batch_id, filed_status, filing_date, payment_date, trrn, member_count, ...)`
- `audit_events(id, actor_user_id, company_id, action, entity_type, entity_id, before_json, after_json, occurred_at, request_id)`

Every tenant-owned table must include `company_id`. Enforce membership and role on the server/database for every operation. A company ID supplied by the browser must never be trusted without checking the authenticated user's membership. Admin 1 cross-company access must be a distinct privileged server-side permission with MFA and audit logging. View users must be prevented from writes at the API/database layer, not merely by hiding controls.

## Known limitations / edge cases

- Browser data is per browser profile and device. It does not sync between users or machines.
- Browser storage can be cleared, copied, inspected, edited, or deleted by the user. IndexedDB database names do not prevent cross-tenant access by a determined user.
- LocalStorage audit logs are not tamper-evident; no reliable forensic audit trail is possible in a static-only site.
- Local password reset only changes a local digest. It cannot revoke an already copied session or reset a password on another device.
- Company deactivation blocks the ordinary login route but cannot revoke exported backups or copies of local data.
- Logo uploads are limited to 500 KB in this prototype; browser storage quota varies.
- Concurrent tabs may overwrite local state. Export backups before upgrades and before testing imports.
- The owner ECR summary reads each company's local IndexedDB on the same browser only. It cannot see another user's or device's company data.
