# PF Automation & ECR Generator

A browser-only PF contribution calculator and 11-field ECR text generator. Designed for static hosting such as GitHub Pages.

## Run locally
1. Extract the ZIP.
2. Open `index.html` in a modern browser (Chrome, Edge, Firefox).
3. Upload the employee master CSV, then upload the monthly wage CSV.
4. Select the wage month under ECR Generator and download the ECR `.txt` file.

No build step, server, API key, database, or login is required.

## GitHub Pages deployment
1. Create a GitHub repository.
2. Upload `index.html`, `styles.css`, `app.js`, and `README.md` to the repository root.
3. In **Settings → Pages**, select **Deploy from a branch**.
4. Select the `main` branch and `/ (root)`, then Save.
5. Open the published Pages URL.

## Employee master CSV template
```csv
employee_code,employee_name,uan,sbu,pension_member
EMP001,Ramesh Kumar,100123456789,Ahmedabad,Yes
```

- `pension_member` accepts `Yes` or `No`.
- Uploading a master updates existing employees with matching employee codes.
- Pension status can also be changed from the Employee Master screen.

## Monthly wage CSV template
```csv
employee_code,gross_wages,pf_wages,vpf,ncp_days,refund_advances
EMP001,25000,15000,0,0,0
```
Only employee codes already present in the master are imported. Unmatched rows are skipped and reported.

## Calculation rules implemented
All calculated values are rounded to the nearest whole rupee per employee.

- **MPF** = PF wages × MPF rate (default 12%)
- **EPS wages** = minimum of PF wages or configured EPS wage ceiling, for pension members only; otherwise 0
- **EPS contribution** = EPS wages × EPS rate (default 8.33%), for pension members only
- **Employer EPF / CPF** = MPF − EPS for pension members; full MPF for non-pension members
- **Employee EPF contribution in ECR** = MPF + VPF
- **EDLI wages** = minimum of PF wages or configured EDLI wage ceiling
- **Admin charges** = PF wages × configured admin rate
- **EDLI charges** = EDLI wages × configured EDLI rate

Default configurable values: MPF 12%, EPS 8.33%, admin 0.5%, EDLI 0.5%, EPS ceiling ₹15,000, EDLI ceiling ₹15,000. These are editable starting values; confirm the rates and ceilings applicable to your establishment before use.

## ECR file layout
Each member line contains 11 fields separated by `#~#`:

1. UAN
2. Member Name
3. Gross Wages
4. EPF Wages (PF wages)
5. EPS Wages
6. EDLI Wages
7. EPF Contribution (employee share = MPF + VPF)
8. EPS Contribution (employer share)
9. EPF–EPS Difference (employer EPF share / CPF)
10. NCP Days
11. Refund of Advances

Admin and EDLI charges are calculated and included in the calculation report/dashboard totals. They are not included in the 11-field ECR row because the supplied ECR reference does not provide fields for these charges.

## Data and privacy
Data is stored in browser `localStorage` on the device and browser where it is entered. It is not transmitted to a server. Use **Export backup** periodically to save a JSON backup. Clearing browser site data or changing browsers/devices can remove or make this data unavailable. This tool generates files for review; it does not log in to EPFO or submit filings. Review the output and file it through the official EPFO employer portal.
