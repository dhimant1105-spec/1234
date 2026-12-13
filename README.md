# PF Automation & ECR Generator: Multi-company Edition

A PF ECR and remittance website for serving several client companies, with its own login and database. No Supabase and no third-party packages.

## Work on your own PC now (Windows)
1. Install Node.js 22.13 or newer from nodejs.org (one time).
2. Extract the zip, then double-click `start-windows.bat`. The website opens in your browser.
3. Sign in and work. Keep the black window open; close it when you finish.

Everything (companies, users, passwords, employees, filings, audit log) is saved in the `data` folder. Only this computer can open the site.

**Back up:** close the black window and copy the `data` folder.

## Later: move to the cloud with your data
1. Close the black window on your PC.
2. Set up the server as described under **Publish**.
3. With the cloud server stopped, copy your whole `data` folder into its `DATA_DIR` folder, then start it.
4. Give clients the website link. They sign in with the same usernames and passwords.

After moving, work only on the website. Changes made on your PC will not reach the cloud.
**Never upload the `data` folder to GitHub.**

## Important: GitHub Pages cannot run this version
Logins and shared company data need a running server. **Keep the code in GitHub and run it on a server** (a cloud VM, or a Node hosting service connected to your GitHub repository). GitHub Pages only serves files.

## Before you replace the old website
The old version keeps data inside each browser. **Open the old site and click Export backup first.** After setting up this version, open the company and click **Import backup**.

## Run it on your own computer (to try it)
1. Install Node.js 22.13 or newer from nodejs.org.
2. In this folder run `node server.js`.
3. Open http://localhost:3000 and sign in as the super admin. You will be asked to set your own password.

## Publish
1. Upload **the contents of this folder** to a GitHub repository (a private repository is recommended). Never upload the `data` folder.
2. On your server or hosting service use this repository, with:
   - Node.js 22.13 or newer
   - Start command `node server.js` (no build step, nothing to install)
   - A **persistent disk**, with the environment variable `DATA_DIR` set to a folder on it. Without this, all data is lost on restart or redeploy.
   - **HTTPS**. Behind the host's HTTPS proxy, set `TRUST_PROXY=1` (secure cookies and real IP addresses in the audit log).
3. Sign in and change the super admin password immediately.

A `Dockerfile` is included for hosts that use containers (mount the persistent disk at `/data`).

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Port to listen on | 3000 |
| `DATA_DIR` | Where the database is kept | `./data` |
| `TRUST_PROXY` | `1` when behind an HTTPS proxy | off |
| `SUPERADMIN_USER`, `SUPERADMIN_PASSWORD` | Used only when the database is first created | `superadmin`, the temporary password given to you |

## Who can do what
| Action | Super admin | Company admin | Company view |
|---|---|---|---|
| Create and de-activate companies and users, reset passwords | Yes | No | No |
| Filed ECR report for all companies, audit log | Yes | No | No |
| Upload, edit, file, import backup, reset data | Yes | Own company | No |
| View and download | Yes | Own company | Own company |

## First steps as super admin
1. **Companies → Add company**: name, establishment code, logo.
2. **Users & Rights → Add user**: choose the company and Admin or View rights. Give the username and temporary password to the user.
3. Users sign in, set their own password and choose the **financial year** (April to March).

## Filing
- Filed needs filing date, payment date and TRRN.
- When marked Filed the ECR is frozen as filed, and wages for that month and type are locked. Set it to Draft to correct them.
- **Filed ECR Report** (super admin): status, member count and total for every company by wage month, with status CSV, member-wise CSV and each filed ECR file.

## Security and upkeep
- Passwords are stored only as salted scrypt hashes. Five wrong attempts lock that sign-in for 15 minutes. Sessions end after 60 minutes idle or 8 hours.
- The audit log records sign-ins, failed sign-ins, changes and downloads. Downloads are reported by the browser, so treat those entries as a record of normal use, not proof.
- **Back up regularly:** stop the server and copy the whole `data` folder.
- Forgotten super admin password: run `node reset-superadmin.js` on the server (with the same `DATA_DIR`).
- Test after changes: `npm test`.
- This holds employee personal data for your clients. Have the hosting and security reviewed before going live.
- This tool prepares files; it does not file with EPFO. Verify all outputs before submission.

## Employee master CSV
```csv
employee_code,employee_name,uan,sbu,date_of_birth,pension_member,superannuation
EMP001,Ramesh Kumar,100123456789,Ahmedabad,15-06-1985,Yes,No
```
Date of birth: `DD-MM-YYYY`, `DD/MM/YYYY`, `DD-Mon-YYYY` or `YYYY-MM-DD` (day before month). Re-uploading an existing employee code updates that employee; blank or missing columns keep the current value. Rejected rows (invalid date, duplicate UAN, UAN in scientific notation) can be downloaded.

## Superannuation rule
- An employee has reached 58 for a wage month if the 58th birthday is on or before the last day of that month (that is, before the following month, when the ECR is filed).
- **Superannuation = YES** and age reached: EPS wages and EPS are zero, the pension amount goes to employer EPF (CPF), and reports show the remark `Superannuated`. The fixed ECR text format has no remarks field.
- **Superannuation = YES** with no date of birth: treated as superannuated.
- **Superannuation = YES** but not yet 58 in that wage month: pension is calculated and a warning is shown. This keeps earlier months unchanged.
- **Superannuation = NO** but age reached: ECR download, copy and Filed status are blocked until corrected (one click marks them YES).
- The whole birthday month is treated as superannuated; no day-wise split of EPS is made. Arrears use the month they are uploaded under. Confirm both treatments for your establishment.

## Regular / Supplement wage CSV
```csv
employee_code,gross_wages,pf_wages,vpf,ncp_days,refund_advances
EMP001,25000,15000,0,0,0
```
Gross wages and PF wages must be non-negative. Gross wages must be greater than or equal to PF wages. VPF, NCP days and refund advances must also be non-negative. Invalid rows are excluded and can be downloaded in an exclusion CSV. Employee codes must exist in the master.

Regular and Supplement both use the standard 11-field ECR structure. They remain separate upload categories and have independent filing status.

## Arrears wage CSV
```csv
employee_code,arrear_epf_wages,arrear_eps_wages,arrear_edli_wages
EMP001,5000,5000,5000
```
The screenshot labels the arrears layout as 9 fields, but its numbered column list and sample row contain **8 values**. This build follows the actual listed columns and sample row, in this order, separated by `#~#`:
1. UAN
2. Member Name
3. Arrear EPF Wages
4. Arrear EPS Wages
5. Arrear EDLI Wages
6. Arrear EPF Employee Share
7. Arrear EPF Employer Share (arrear EPF share less EPS share)
8. Arrear EPS Share

Calculation follows the supplied example: employee arrear share = arrear EPF wages × configured MPF rate; EPS share = arrear EPS wages × configured EPS rate for pension members; employer EPF share = employee-share-rate calculation less EPS share. For non-pension members, EPS share is zero. The example values ₹5,000, ₹5,000, ₹5,000 at 12% / 8.33% produce employee share ₹600, EPS ₹417 and employer EPF ₹183.

If a separate ninth field is required, its name and calculation are not present in the supplied screenshot/example and will need to be specified before adding it.
## Contribution calculations
All calculations are rounded to the nearest whole rupee per employee.
- MPF = PF wages × MPF rate (default 12%).
- EPS wages = minimum of PF wages or EPS ceiling for pension members; zero for non-pension members.
- EPS = EPS wages × EPS rate (default 8.33%) for pension members.
- Employer EPF / CPF = MPF − EPS for pension members; full MPF for non-pension members.
- Employee regular EPF contribution = MPF + VPF.
- EDLI wages = minimum of PF wages or EDLI ceiling.
- Admin charges = PF wages × configured admin rate.
- EDLI charges = EDLI wages × configured EDLI rate.

Defaults: MPF 12%, EPS 8.33%, admin 0.5%, EDLI 0.5%, EPS ceiling ₹15,000 and EDLI ceiling ₹15,000. Confirm the rates and ceilings applicable to your establishment before use.

