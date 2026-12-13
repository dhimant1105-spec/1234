"use strict";
/* Run with: npm test */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

let base, server, dir;
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-"));
  server = spawn(process.execPath, ["server.js"], { cwd: path.join(__dirname, ".."), env: { ...process.env, PORT: "0", DATA_DIR: dir, SUPERADMIN_PASSWORD: "Start-pass1" } });
  base = await new Promise((ok, bad) => { server.stdout.on("data", d => { const m = /http:\/\/localhost:\d+/.exec(d); if (m) ok(m[0]); }); server.on("exit", bad); });
});
test.after(() => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

function client() {
  let cookie = "";
  return async (method, url, body, header = true) => {
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", cookie, ...(header ? { "X-Requested-With": "pf" } : {}) }, body: body && JSON.stringify(body) });
    if (res.headers.get("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}
async function signIn(username, password, next) {
  const c = client();
  assert.equal((await c("POST", "/api/login", { username, password })).status, 200);
  if (next) assert.equal((await c("POST", "/api/password", { current: password, next })).status, 200);
  return c;
}

test("super admin, companies, rights, isolation, filing and audit", async () => {
  assert.equal((await client()("GET", "/api/companies")).status, 401);
  const boss = client();
  await boss("POST", "/api/login", { username: "superadmin", password: "Start-pass1" });
  assert.equal((await boss("GET", "/api/companies")).status, 403, "password must be changed first");
  assert.equal((await boss("POST", "/api/password", { current: "Start-pass1", next: "Better-pass2" })).status, 200);
  assert.equal((await boss("POST", "/api/companies", { name: "X", code: "AAAAA1" }, false)).status, 403, "cross-site requests are blocked");

  const a = (await boss("POST", "/api/companies", { name: "Alpha", code: "GJAHD0000001" })).body.id;
  const b = (await boss("POST", "/api/companies", { name: "Beta", code: "GJAHD0000002" })).body.id;
  for (const [companyId, username, role] of [[a, "alpha.admin", "admin"], [a, "alpha.view", "view"], [b, "beta.admin", "admin"]])
    assert.equal((await boss("POST", "/api/users", { companyId, username, role, password: "Temp-pass1" })).status, 200);
  const admin = await signIn("alpha.admin", "Temp-pass1", "Alpha-pass1");
  const view = await signIn("alpha.view", "Temp-pass1", "Alpha-pass2");
  const other = await signIn("beta.admin", "Temp-pass1", "Beta-pass11");

  const employees = [{ code: "E1", name: "Ramesh", uan: "100123456789", sbu: "Ahmedabad", dob: "1985-06-15", pension: true, superannuated: false }];
  const wages = [{ code: "E1", gross: 25000, pf: 15000, vpf: 0, ncp: 0, refund: 0 }];
  const put = await admin("PUT", `/api/c/${a}/data`, { parts: { employees: { v: employees, ver: 0 }, "wages|2026-04|Regular": { v: wages, ver: 0 } } });
  assert.equal(put.status, 200);

  // view rights: read and download only
  assert.equal((await view("GET", `/api/c/${a}/data?fy=2026`)).body.data.employees.length, 1);
  assert.equal((await view("PUT", `/api/c/${a}/data`, { parts: { employees: { v: [], ver: 1 } } })).status, 403);
  assert.equal((await view("POST", `/api/c/${a}/filing`, { month: "2026-04", type: "Regular" })).status, 403);
  assert.equal((await view("POST", `/api/c/${a}/reset`, {})).status, 403);
  assert.equal((await view("GET", `/api/c/${a}/backup`)).status, 200);
  // isolation between companies, and no super admin functions for company users
  for (const [m, u] of [["GET", `/api/c/${a}/data?fy=2026`], ["GET", `/api/c/${a}/backup`], ["POST", `/api/c/${a}/reset`], ["GET", `/api/c/${a}/filed?month=2026-04&type=Regular`]])
    assert.equal((await other(m, u, m === "POST" ? {} : undefined)).status, 403, u);
  assert.equal((await other("GET", `/api/c/${b}/data?fy=2026`)).body.data.employees.length, 0);
  for (const u of ["/api/companies", "/api/users", "/api/audit", "/api/admin/filed?from=2026-04&to=2026-04"]) assert.equal((await admin("GET", u)).status, 403, u);
  // financial year limits the months loaded
  assert.deepEqual((await admin("GET", `/api/c/${a}/data?fy=2025`)).body.data.wages, {});
  // stale saves are refused
  assert.equal((await admin("PUT", `/api/c/${a}/data`, { parts: { employees: { v: [], ver: 0 } } })).status, 409);

  // filing freezes the ECR and locks the wages
  const filing = { month: "2026-04", type: "Regular", status: "Filed", filingDate: "2026-05-10", paymentDate: "2026-05-11", trrn: "TR123" };
  assert.equal((await admin("POST", `/api/c/${a}/filing`, filing)).status, 200);
  assert.equal((await admin("PUT", `/api/c/${a}/data`, { parts: { "wages|2026-04|Regular": { v: [], ver: put.body.versions["wages|2026-04|Regular"] } } })).status, 423);
  await admin("PUT", `/api/c/${a}/data`, { parts: { settings: { v: { mpfRate: 10 }, ver: 0 } } });
  const ecr = (await boss("GET", `/api/admin/filed/ecr?company=${a}&month=2026-04&type=Regular`)).body.text;
  assert.equal(ecr, "100123456789#~#Ramesh#~#25000#~#15000#~#15000#~#15000#~#1800#~#1250#~#550#~#0#~#0\r\n");
  const report = (await boss("GET", "/api/admin/filed?from=2026-04&to=2026-04")).body;
  assert.deepEqual(report.map(r => [r.company, r.status, r.members]), [["Alpha", "Filed", 1], ["Beta", "No data", 0]]);
  assert.equal((await boss("GET", "/api/admin/filed/members?from=2026-04&to=2026-04")).body[0].uan, "100123456789");

  // password reset and de-activation end sessions
  const users = (await boss("GET", "/api/users")).body;
  const id = users.find(u => u.username === "alpha.view").id;
  await boss("POST", `/api/users/${id}/password`, { password: "Reset-pass1" });
  assert.equal((await view("GET", "/api/me")).status, 401);
  await boss("PUT", `/api/companies/${a}`, { active: false });
  assert.equal((await admin("GET", "/api/me")).status, 401);
  assert.equal((await client()("POST", "/api/login", { username: "alpha.admin", password: "Alpha-pass1" })).status, 403);
  await boss("PUT", `/api/companies/${a}`, { active: true });
  await signIn("alpha.admin", "Alpha-pass1");

  const log = (await boss("GET", `/api/audit?company=${a}`)).body.map(x => x.action);
  for (const action of ["Login", "Data changed", "Filing saved", "Password reset", "Company deactivated", "Login blocked"]) assert.ok(log.includes(action), action);

  // backup import and repeated wrong passwords
  const backup = (await boss("GET", `/api/c/${a}/backup`)).body;
  assert.equal((await other("POST", `/api/c/${b}/backup`, backup)).status, 200);
  assert.equal((await other("GET", `/api/c/${b}/data?fy=2026`)).body.data.filing["2026-04|Regular"].status, "Filed");
  const guess = client();
  for (let i = 0; i < 5; i++) await guess("POST", "/api/login", { username: "beta.admin", password: "nope" });
  assert.equal((await guess("POST", "/api/login", { username: "beta.admin", password: "Beta-pass11" })).status, 429);
});
