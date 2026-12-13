# PF Automation & ECR Generator — Multi-Company Pro (v2.0)

A full-stack PF statutory workspace with a direct website login, PostgreSQL-backed storage, company separation, role-based access, audit logs, employee and wage management, ECR export and filing reports.

## Important deployment note

This is **not a GitHub Pages-only website**. GitHub Pages hosts static files and cannot run the secure Node.js backend or PostgreSQL database required for login, company isolation and long-term cloud storage. Publish this repository to GitHub as the source code, then deploy the Node.js application to a server/hosting provider and connect it to a persistent PostgreSQL database. Do not put `.env` or passwords in GitHub.

## Features included

### Super Admin
- Direct login at your own website URL (no Supabase authentication).
- Create multiple client companies with unique company codes.
- Activate or deactivate company workspaces.
- Capture registered/legal name, EPF establishment ID, address and contact details; upload a company logo (PNG/JPG/WebP, maximum 2 MB).
- Create company logins and assign Admin or View-only roles.
- Enable/disable company users and reset their passwords.
- Select a company workspace and inspect company filing reports.
- View audit logs across companies.

### Company workspace
- Separate employee, wage, settings, filing and report data per company in PostgreSQL.
- Company users cannot access another company's data.
- Company Admin can be given edit permission; View-only users can review but cannot save changes.
- Financial year selection is available from the top bar after login and is saved per user.
- Employee master: add employees individually or upload CSV; includes employee code, name, UAN, SBU and pension membership.
- Monthly wage upload: Regular, Arrears and Supplement categories.
- Wage validation and rejected-row CSV export.
- Configurable MPF, EPS, admin and EDLI rates and wage ceilings.
- ECR text generation, filing status, filing date, payment date, TRRN and challan amount.
- Employee-wise remittance and SBU-wise reports; CSV export.
- Company workspace JSON backup and restore.
- Audit events for login/logout, company selection, company/user management, password resets, financial-year selection and workspace updates.

## First-time setup (local computer)

Requirements: Node.js 20+ and PostgreSQL 14+.

1. Create a PostgreSQL database named `pf_automation`.
2. Extract this ZIP into a folder.
3. Copy `.env.example` to a new file named `.env`.
4. Edit `.env` and set `DATABASE_URL` to your PostgreSQL connection string.
5. Change `SESSION_SECRET` to a long random secret (at least 32 characters). For a local PostgreSQL server, update `DATABASE_URL` to match the database user/password you created.
6. Set a strong `BOOTSTRAP_ADMIN_PASSWORD` (at least 12 characters). The starter value in `.env.example` is only for initial local testing; replace it before exposing the site publicly.
7. Open a terminal in this folder and run:

   ```bash
   npm install
   npm start
   ```

8. Open `http://localhost:3000`.
9. Sign in with the bootstrap credentials you set in `.env`:
   - Username: `admin` (unless you changed `BOOTSTRAP_ADMIN_USERNAME`)
   - Password: the value of `BOOTSTRAP_ADMIN_PASSWORD`
10. Change the password immediately using **Change password**.
11. Create your first company, open its workspace, then create company users.

The initial Super Admin is created only when the database has no Super Admin account. Later restarts do not reset its password.

## Docker setup

A `docker-compose.yml` is included for a simple local server + PostgreSQL setup. Copy `.env.example` to `.env`, change the secrets, and run:

```bash
docker compose up -d --build
```

Open `http://localhost:3000`. PostgreSQL data is stored in the named Docker volume `pf_pgdata`, so it survives container restarts. Keep separate off-site backups as well.

## Deploying from GitHub

1. Create a private GitHub repository for this application.
2. Upload the extracted project files. Do **not** upload `.env`, database dumps or customer data.
3. Connect the repository to a Node.js hosting service or deploy it on your own VPS using Docker.
4. Provision a persistent PostgreSQL database and configure `DATABASE_URL` in the host's environment variables. For managed PostgreSQL providers that require TLS, set `DATABASE_SSL=true`.
5. Configure `SESSION_SECRET`, `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`, `NODE_ENV=production` and `PORT` in the host's secret/environment settings.
6. Enable HTTPS. In production the session cookie is marked Secure and the app expects HTTPS.
7. Make a database backup before each major upgrade and schedule regular automated PostgreSQL backups.

GitHub Pages alone will not run this application. The GitHub repository is the code source; the Node.js host and PostgreSQL service run the actual website and store the data.

## CSV formats

Employee master:

```csv
employee_code,employee_name,uan,sbu,pension_member
EMP001,Ramesh Kumar,100123456789,Ahmedabad,Yes
```

Regular / Supplement:

```csv
employee_code,gross_wages,pf_wages,vpf,ncp_days,refund_advances
EMP001,25000,15000,0,0,0
```

Arrears:

```csv
employee_code,arrear_epf_wages,arrear_eps_wages,arrear_edli_wages
EMP001,5000,5000,5000
```

## Calculation logic in this version

- MPF = PF wages × configured MPF rate.
- Pension member: EPS wages are limited to the configured EPS ceiling; EPS = EPS wages × configured pension rate; employer CPF/EPF = MPF − EPS.
- Non-pension member: employer CPF = PF wages × separately configured CPF rate (default 3.67%).
- Employee contribution = MPF + VPF.
- EDLI wages are limited to configured EDLI ceiling; EDLI = EDLI wages × EDLI rate.
- Admin charges = PF wages × admin rate.
- Per-employee amounts are rounded to the nearest whole rupee.
- Arrears export follows the 8 values present in the supplied arrears example: UAN, name, arrear EPF wages, arrear EPS wages, arrear EDLI wages, employee arrear share, employer EPF share and EPS share. The source screenshot labels this as 9 fields, but lists and exemplifies only 8; a ninth field cannot be safely invented.

Default rates: MPF 12%, EPS 8.33%, non-pension CPF 3.67%, admin 0.5%, EDLI 0.5%, EPS ceiling ₹15,000 and EDLI ceiling ₹15,000. Confirm applicable statutory rates, ceilings, ECR file structure and establishment-specific rules before production filing. This software prepares files; it does not connect to EPFO or submit returns.

## Security and operational notes

- Passwords are hashed using bcrypt; sessions are stored in PostgreSQL.
- Company access is enforced on the server, not only hidden in the browser.
- Keep the repository private while it contains development configuration. Never commit `.env`.
- Use a unique strong bootstrap password and session secret.
- Configure HTTPS, least-privilege database access and regular encrypted off-site backups.
- Uploaded logos are stored under `uploads/`; persist this directory on the host or use persistent object storage.
- Before selling or using this for live client payroll, arrange independent security review, test with non-production data, and verify the current EPFO ECR specification and all statutory calculations.

## Project structure

- `server.js` — Express API, authentication, company isolation, user management and audit.
- `public/` — browser interface.
- `db/schema.sql` — PostgreSQL tables.
- `uploads/` — company logos (created automatically).
- `.env.example` — environment variable template.
