# PF Automation & ECR Generator — Enhanced Edition

A static, browser-only PF utility for GitHub Pages. No server, login, API key or build process is required.

## Features
- Monthly wage upload types: **Regular**, **Arrears**, **Supplement**, with validation and exclusion CSV.
- Employee master: add/edit individually, bulk update or remove, bulk CSV upload and download.
- Date of birth and Superannuation (YES/NO) for each employee.
- Superannuation check in the ECR Generator.
- Reports: Return report, employee-wise, SBU-wise, TRRN-wise and superannuated employees.
- Up to 50,000 employees and 50,000 rows per ECR.
- Draft / Filed status per wage month and type; JSON backup export and import.

## Publish on GitHub Pages
1. Extract this ZIP.
2. Upload `index.html`, `styles.css`, `app.js`, and `README.md` to the root of a GitHub repository.
3. Open **Settings → Pages**.
4. Choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.

## Updating an existing site
Replace `index.html`, `styles.css`, `app.js` and `README.md` in the repository. Export a backup from the old version first. Data saved by the previous version is moved into the new storage automatically on first load when the site address is unchanged. Hard-refresh (Ctrl+F5) after publishing.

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

## Filing and reports
Filing status is stored separately by month and type. When status is Filed, date of filing, date of payment and TRRN are mandatory. Challan amount is optional. Reports include:
- Employee-wise contribution and charge total.
- SBU-wise employee count and calculated remittance total.
- TRRN-wise challan summary for Filed records with a TRRN.
- Return report: employee count, Employee EPF, Employer EPF, EPS, admin, EDLI and total for each type and combined. Employees present in more than one type are counted once in the combined row.
- Report download selector for the selected month and wage type filter.

Employee and SBU remittance totals are calculated from contribution and charge amounts. TRRN summary uses the entered challan amount when present; otherwise it uses the calculated total for that filed month/type.

## Data storage and limitations
Data is stored in the browser's IndexedDB and is not sent to a server. It exists only in that browser on that device: export backups regularly. Clearing site data removes it. Do not edit in two tabs at once. This tool prepares local files; it does not file with EPFO. Verify all outputs before submission.


## Demo sign-in added
- Username: `admin`
- Password: `PF@12345`
- Use the Logout button in the top bar to end the browser session.

**Important security limitation:** this is a temporary front-end demonstration login. The username and password are visible in the website source and can be bypassed by a technically capable person. It is not secure authentication and must not protect real UAN, salary, or other confidential employee data. The website still stores data locally in the current browser only; it does not synchronise between computers or provide long-term cloud backup.


## Multi-company and role features (browser-only add-on)
- Super Admin sign-in: username `superadmin`, password `PF@12345`.
- The Super Admin can create multiple companies, assign a company code and optional logo, activate/deactivate companies, and open each company workspace.
- Super Admin can create company users with either **Admin** (make changes and view) or **View only** (view and download) access.
- Each company uses a separate browser IndexedDB database. Company users are restricted to their assigned company.
- Super Admin can download an all-company filing-status report for a selected wage month, including wage-record counts, employee master counts, TRRN and challan details.
- A local audit log records sign-ins and key user actions and can be downloaded as CSV.
- Users select a financial year after sign-in; wage month selectors are limited to that financial year.

### Important limitation of no-backend mode
This implementation intentionally uses browser storage only. Login passwords, company lists, roles, permissions and audit data are stored in the browser and can be inspected or changed by a technically capable user. It is suitable only as a local prototype/demo with dummy data. It is **not secure multi-tenant isolation**: company data is separated by browser database name, but anyone with access to the same browser profile or developer tools may access it. Different computers/browsers do not share data. A secure client-facing product with enforceable access control, central backup and cross-device access cannot be achieved without a trusted backend/authentication service.
