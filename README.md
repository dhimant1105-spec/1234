# PF Automation — Multi-company local prototype\n\nA static, browser-only PF utility for GitHub Pages. No server, login, API key or build process is required.

## Features
- Monthly wage upload types: **Regular**, **Arrears**, **Supplement**, with validation and exclusion CSV.
- Employee master: add/edit individually, bulk update or remove, bulk CSV upload and download.
- Date of birth and Superannuation (YES/NO) for each employee.
- Superannuation check in the ECR Generator.
- Reports: Return report, employee-wise, SBU-wise, TRRN-wise and superannuated employees.
- Up to 50,000 employees and 50,000 rows per ECR.
- Draft / Filed status per wage month and type; JSON backup export and import.

\n\n## Multi-company prototype additions
- Standalone login page and owner console.
- Admin 1 can create/activate/deactivate companies and create company users with Admin 2 or View roles.
- Admin 2 and View users are assigned to a company and enter its workspace.
- Company workspaces use separate IndexedDB database names in the current browser.
- Financial year selection is stored per company in local browser storage.
- Owner console shows a cross-company wage-month filing/member summary and local audit events.
- View role hides editing actions in the UI.

## First login
Open `login.html`. On first use the local bootstrap owner account is:
- Username: `owner@pfdemo.local`
- Password: `ChangeMe123!`

Change this password immediately in the Owner Console. This is a demo bootstrap credential, not a secure production identity.

## Critical security and deployment warning
This build is a **browser-only demonstration**, not a secure multi-tenant payroll system. GitHub Pages serves static files and provides no trusted server-side identity, authorization, tenant enforcement, password reset, or protected storage. Browser localStorage/IndexedDB can be read, edited, cleared, copied, or replaced by the person using that browser. SHA-256 password digests and client-side role checks do not fix this. A malicious user can bypass the UI and access or alter local records. Company separation here is logical separation within one browser profile only.

Data does not synchronize across browsers, devices, or users. Deactivating a company blocks the normal login flow but cannot revoke copies or backups already exported. The Owner Console's audit history is local and can be modified/deleted by anyone with browser access. Password reset changes only the local account record; it cannot remotely reset a user's credentials.

**Do not use this local-only edition for real employee UAN, salary, payroll, or statutory filing data where confidentiality or integrity is required.** For production, retain GitHub Pages for the frontend if desired, but add a trusted backend (for example Firebase Authentication + Firestore security rules, or another server-side identity/database service). Enforce tenant membership and role permissions in database rules/API on every read and write; never trust a company ID or role sent by the browser.

## Storage and backups
Each company has its own IndexedDB database on the current browser. Export backups frequently. Browser storage quotas vary; logos and large backups should not be stored as base64 in localStorage. This prototype stores company logo files as small data URLs in the local company directory and is suitable only for small test logos. Browser clearing, private browsing, profile changes, and device changes can remove or strand the data.

## GitHub Pages
Upload all files in this folder to the repository root and enable Settings → Pages → Deploy from branch → `main` → `/ (root)`. Open `login.html`.
