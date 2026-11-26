# PF & ECR Automation

A static, browser-based PF contribution calculator and ECR text-file generator.

## Publish on GitHub Pages
1. Create a new GitHub repository.
2. Upload `index.html` to the repository root.
3. Open **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**.
5. Select the `main` branch and `/ (root)`, then Save.
6. Open the published Pages URL after deployment.

## Upload formats

### Employee master CSV
Headers: `employee_code,employee_name,uan,sbu,pension_member`

### Monthly wage CSV
Headers: `employee_code,gross_wages,pf_wages,vpf`

Use the Download template buttons in the website for sample files.

## Calculation logic implemented
- MPF = PF wages × configured MPF rate (default 12%).
- Pension member: EPS wages = minimum of PF wages, PF wage ceiling and EPS wage ceiling; EPS = EPS wages × configured EPS rate (default 8.33%); CPF = MPF − EPS.
- Non-pension member: CPF = PF wages × configured CPF rate (default 12%). EPS is zero.
- EDLI wages = minimum of PF wages and EDLI wage ceiling; EDLI charges = EDLI wages × configured EDLI rate.
- Admin charges = PF wages × configured admin rate.
- Employee EPF total = MPF + VPF.
- All calculated amounts are rounded to whole rupees.
- ECR text row order: UAN, Member Name, Gross Wages, EPF Wages, EPS Wages, EDLI Wages, EPF Contribution, EPS Contribution, EPF-EPS Difference, NCP Days, Refund of Advances. Delimiter: `#~#`.

## Important notes
- Default admin/EDLI rates and wage ceilings are editable placeholders. Verify all applicable statutory settings before filing.
- The app runs entirely in the browser and stores data in that browser's local storage. It does not sync between users or devices. Use Export backup regularly.
- This is an operational calculator and file formatter, not a statutory compliance certification. Verify the generated ECR with the EPFO portal's current validation rules before upload.
- For production use, consider adding authentication, role-based access, server-side backups and audit logs. GitHub Pages is a static hosting service and does not provide a secure database or login backend.
