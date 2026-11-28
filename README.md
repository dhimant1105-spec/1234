# PF Automation & ECR Generator — Enhanced Edition

A static, browser-only PF utility for GitHub Pages. No server, login, API key or build process is required.

## New features in this edition
- Monthly wage upload type selector: **Regular**, **Arrears**, **Supplement**.
- Separate arrears input and 9-field `#~#` ECR output.
- Draft / Filed status stored separately for each wage month and upload type.
- Filed metadata: date of filing, date of payment, TRRN and optional challan amount paid.
- Wage validation: negative values are rejected; for Regular and Supplement, gross wages must be greater than or equal to PF wages.
- Exclusion CSV download for rejected rows, including employee code and reason.
- Reports: employee-wise remittance, SBU-wise totals, TRRN-wise challan totals, and consolidated CSV export.
- JSON backup export and import.

## Publish on GitHub Pages
1. Extract this ZIP.
2. Upload `index.html`, `styles.css`, `app.js`, and `README.md` to the root of a GitHub repository.
3. Open **Settings → Pages**.
4. Choose **Deploy from a branch**, select `main` and `/ (root)`, then Save.

## Employee master CSV
```csv
employee_code,employee_name,uan,sbu,pension_member
EMP001,Ramesh Kumar,100123456789,Ahmedabad,Yes
```
Pension member accepts Yes/No and can be changed in the Employee Master page.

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
- Consolidated CSV export for the selected month and wage type filter.

Employee and SBU remittance totals are calculated from contribution and charge amounts. TRRN summary uses the entered challan amount when present; otherwise it uses the calculated total for that filed month/type.

## Data storage and limitations
Data is stored in browser `localStorage` and is not transmitted to a server. Use Export backup regularly and Import backup to restore. Clearing browser data or using another browser/device can make the data unavailable. This tool prepares local files; it does not connect to or file with EPFO. Verify all outputs and applicable filing rules before submission.
