"use strict";
/* PF Automation server: logins, companies, users, company data, audit log. No external packages. */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const { open, hashPassword, verifyPassword, newToken, sha, passwordProblem } = require("./lib/db");
const PF = require("./public/calc.js");

const PORT = Number(process.env.PORT) || 3000;
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const SESSION_HOURS = 8, IDLE_MINUTES = 60, MAX_EMPLOYEES = 50000;
const db = open();

const q = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try { const v = fn(); db.exec("COMMIT"); return v; } catch (e) { db.exec("ROLLBACK"); throw e; }
}
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };
const now = () => new Date().toISOString();

/* ---------- Request helpers ---------- */
const clientIp = req => (TRUST_PROXY && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || req.socket.remoteAddress || "";
const isHttps = req => TRUST_PROXY && req.headers["x-forwarded-proto"] === "https";

function readBody(req, limit) {
  return new Promise((ok, bad) => {
    const chunks = []; let size = 0;
    req.on("data", c => { size += c.length; if (size > limit) { bad(new HttpError(413, "Upload is too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { const v = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}; v && typeof v === "object" ? ok(v) : bad(new HttpError(400, "Invalid request")); } catch { bad(new HttpError(400, "Invalid request")); } });
    req.on("error", bad);
  });
}
const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer"
};
function send(req, res, status, body, type = "application/json; charset=utf-8", extra = {}) {
  let data = Buffer.from(type.startsWith("application/json") ? JSON.stringify(body) : body);
  const headers = { ...SECURITY_HEADERS, "Content-Type": type, "Cache-Control": "no-store", ...extra };
  if (data.length > 1024 && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) { data = zlib.gzipSync(data); headers["Content-Encoding"] = "gzip"; }
  headers["Content-Length"] = data.length;
  res.writeHead(status, headers); res.end(data);
}

/* ---------- Audit ---------- */
function audit(req, user, companyId, action, detail = "") {
  const c = companyId ? q("SELECT name FROM companies WHERE id=?", companyId) : null;
  run("INSERT INTO audit(at,user_id,username,role,company_id,company_name,action,detail,ip) VALUES(?,?,?,?,?,?,?,?,?)",
    now(), user?.id ?? null, user?.username ?? "", user?.role ?? "", companyId ?? null, c?.name ?? "", action, String(detail).slice(0, 500), clientIp(req));
}

/* ---------- Sessions ---------- */
const attempts = new Map(); // failed logins
const LOCK_MS = 15 * 60000;
function locked(k, max) { const a = attempts.get(k); if (a && Date.now() - a.at > LOCK_MS) { attempts.delete(k); return false; } return !!a && a.n >= max; }
function countFailure(k) { const a = attempts.get(k) || { n: 0 }; attempts.set(k, { n: a.n + 1, at: Date.now() }); if (attempts.size > 10000) attempts.clear(); }

const cookieOf = req => /(?:^|;\s*)pfsid=([a-f0-9]{64})/.exec(req.headers.cookie || "")?.[1];
const cookie = (req, value, age) => `pfsid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${isHttps(req) ? "; Secure" : ""}`;

function currentUser(req) {
  const token = cookieOf(req);
  if (!token) return null;
  const s = q("SELECT * FROM sessions WHERE token=?", sha(token));
  if (!s || s.expires < Date.now() || Date.now() - s.seen > IDLE_MINUTES * 60000) return null;
  const u = q("SELECT * FROM users WHERE id=?", s.user_id);
  if (!u || !u.active) return null;
  if (u.role !== "super" && !q("SELECT 1 FROM companies WHERE id=? AND active=1", u.company_id)) return null;
  run("UPDATE sessions SET seen=? WHERE token=?", Date.now(), s.token);
  return u;
}
const publicCompany = c => c && { id: c.id, name: c.name, code: c.code, logo: c.logo, active: !!c.active };
const profile = u => ({
  user: { id: u.id, username: u.username, name: u.name, role: u.role, mustChange: !!u.must_change },
  company: u.company_id ? publicCompany(q("SELECT * FROM companies WHERE id=?", u.company_id)) : null
});
const endSessions = (userId, except = "") => run("DELETE FROM sessions WHERE user_id=? AND token<>?", userId, except);

/* ---------- Company data ---------- */
const readPart = (cid, k, dflt) => { const row = q("SELECT v FROM kv WHERE company_id=? AND k=?", cid, k); return row ? JSON.parse(row.v) : dflt; };
const nextVer = cid => q("SELECT COALESCE(MAX(ver),0)+1 AS v FROM kv WHERE company_id=?", cid).v;
const writePart = (cid, k, v, ver) => run("INSERT INTO kv(company_id,k,v,ver) VALUES(?,?,?,?) ON CONFLICT(company_id,k) DO UPDATE SET v=excluded.v, ver=excluded.ver", cid, k, JSON.stringify(v), ver);

const WAGE_KEY = /^(wages|rejected)\|(\d{4}-(0[1-9]|1[0-2]))\|(Regular|Arrears|Supplement)$/;
const str = (v, max = 200) => String(v ?? "").slice(0, max);
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const isoDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "";
const list = v => Array.isArray(v) ? v : fail(400, "Invalid data");
const reasons = v => list(v).slice(0, MAX_EMPLOYEES).map(x => ({ code: str(x.code, 80), reason: str(x.reason, 400) }));

/* Only known fields with the expected types are stored. */
function clean(k, v) {
  if (k === "employees") {
    if (list(v).length > MAX_EMPLOYEES) fail(400, "Employee limit reached");
    return v.map(e => ({ code: str(e.code, 80), name: str(e.name), uan: str(e.uan, 40), sbu: str(e.sbu, 100), dob: isoDate(e.dob), pension: !!e.pension, superannuated: !!e.superannuated }));
  }
  if (k === "settings") return Object.fromEntries(Object.entries(PF.DEFAULTS).map(([n, d]) => [n, Math.max(0, num(v?.[n] ?? d))]));
  if (k === "masterRejected") return reasons(v);
  const m = WAGE_KEY.exec(k);
  if (!m) fail(400, "Invalid data");
  if (m[1] === "rejected") return reasons(v);
  if (list(v).length > MAX_EMPLOYEES) fail(400, "Row limit reached");
  return v.map(w => m[4] === "Arrears"
    ? { code: str(w.code, 80), arrearEpf: num(w.arrearEpf), arrearEps: num(w.arrearEps), arrearEdli: num(w.arrearEdli) }
    : { code: str(w.code, 80), gross: num(w.gross), pf: num(w.pf), vpf: num(w.vpf), ncp: num(w.ncp), refund: num(w.refund) });
}

const emptyFiling = () => ({ status: "Draft", filingDate: "", paymentDate: "", trrn: "", challanAmount: "" });
const cleanFiling = f => ({
  status: f?.status === "Filed" ? "Filed" : "Draft", filingDate: isoDate(f?.filingDate), paymentDate: isoDate(f?.paymentDate),
  trrn: str(f?.trrn, 60).trim(), challanAmount: f?.challanAmount === "" || f?.challanAmount == null ? "" : String(Math.max(0, num(f.challanAmount)))
});

function itemsOf(cid, month, type) {
  const settings = { ...PF.DEFAULTS, ...readPart(cid, "settings", {}) };
  const index = PF.indexEmployees(readPart(cid, "employees", []));
  const rows = readPart(cid, `wages|${month}|${type}`, []);
  return { items: PF.buildItems(rows, index, month, type, settings), checks: PF.runChecks(rows, index, month) };
}
/* What was filed is frozen, so later master or rate changes do not alter a filed ECR. */
function snapshot(cid, month, type, username) {
  const { items } = itemsOf(cid, month, type);
  const members = items.map(x => ({ code: x.e.code, name: x.e.name, uan: x.e.uan, sbu: x.e.sbu, employee: x.c.employee, cpf: x.c.cpf, eps: x.c.eps, admin: x.c.admin, edli: x.c.edli, total: PF.totalOf(x.c), remarks: x.remarks }));
  run("INSERT OR REPLACE INTO filed(company_id,month,type,ecr,members,filed_at,filed_by) VALUES(?,?,?,?,?,?,?)",
    cid, month, type, items.map(x => PF.lineFor(x, type)).join("\r\n") + "\r\n", JSON.stringify(members), now(), username);
}

function companyData(cid, months) {
  const out = { employees: [], settings: { ...PF.DEFAULTS }, filing: {}, masterRejected: [], wages: {}, rejected: {} }, versions = {};
  for (const row of all("SELECT k,v,ver FROM kv WHERE company_id=?", cid)) {
    const m = WAGE_KEY.exec(row.k);
    if (m && months && !months.includes(m[2])) continue;
    const v = JSON.parse(row.v);
    versions[row.k] = row.ver;
    if (!m) out[row.k] = v;
    else if (m[1] === "wages") (out.wages[m[2]] ||= {})[m[4]] = v;
    else out.rejected[`${m[2]}|${m[4]}`] = v;
  }
  return { data: out, versions };
}

/* Replaces everything held for one company (backup import or reset). */
function replaceCompanyData(cid, backup, username) {
  transaction(() => {
    const ver = nextVer(cid);
    run("DELETE FROM kv WHERE company_id=?", cid);
    run("DELETE FROM filed WHERE company_id=?", cid);
    if (!backup) return;
    const put = (k, v) => writePart(cid, k, clean(k, v), ver);
    put("employees", (backup.employees || []).map(e => ({ ...e })));
    put("settings", backup.settings || {});
    put("masterRejected", backup.masterRejected || []);
    for (const [month, byType] of Object.entries(backup.wages || {}))
      for (const [type, rows] of Object.entries(Array.isArray(byType) ? { Regular: byType } : byType)) put(`wages|${month}|${type}`, rows);
    for (const [k, rows] of Object.entries(backup.rejected || {})) put(`rejected|${k}`, rows);
    const filing = {};
    for (const [k, f] of Object.entries(backup.filing || {})) {
      const [month, type] = k.split("|");
      if (!WAGE_KEY.test(`wages|${k}`)) continue;
      filing[k] = cleanFiling(f);
      if (filing[k].status === "Filed") snapshot(cid, month, type, username);
    }
    writePart(cid, "filing", filing, ver);
  });
}

/* ---------- Validation for companies and users ---------- */
function companyFields(body) {
  const name = str(body.name, 120).trim(), code = str(body.code, 40).trim().toUpperCase(), logo = String(body.logo || "");
  if (!name) fail(400, "Company name is required");
  if (!/^[A-Z0-9\/\-]{5,30}$/.test(code)) fail(400, "Establishment code must be 5 to 30 letters, numbers, / or -");
  if (logo && (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 300000)) fail(400, "Logo must be a PNG, JPG or WebP image under 200 KB");
  return { name, code, logo };
}
function checkPassword(p) { const problem = passwordProblem(p); if (problem) fail(400, problem); return p; }
const needCompany = id => q("SELECT * FROM companies WHERE id=?", id) || fail(404, "Company not found");
const needUser = id => q("SELECT * FROM users WHERE id=? AND role<>'super'", id) || fail(404, "User not found");
const duplicate = e => /UNIQUE/.test(e.message);

/* ---------- Routes ---------- */
const routes = [];
/* who: "public", "any" (signed in), "super", "read" (company member or super), "write" (company admin or super) */
const route = (method, pattern, who, handler, limit = 500000) => routes.push({ method, re: new RegExp(`^${pattern}$`), who, handler, limit });

route("POST", "/api/login", "public", async ({ req, res, body }) => {
  const username = str(body.username, 80).trim(), ip = clientIp(req), k = `${ip}|${username.toLowerCase()}`;
  if (locked(k, 5) || locked(ip, 30)) fail(429, "Too many failed attempts. Try again in 15 minutes.");
  countFailure(k); countFailure(ip); // counted before the slow check so parallel guesses are limited
  const u = q("SELECT * FROM users WHERE username=?", username);
  const good = await verifyPassword(str(body.password, 200), u?.password);
  const company = u?.company_id ? q("SELECT * FROM companies WHERE id=?", u.company_id) : null;
  if (!good || !u) { audit(req, u || { username }, u?.company_id, "Login failed"); fail(401, "Wrong username or password"); }
  attempts.delete(k); attempts.delete(ip);
  if (!u.active || (u.role !== "super" && !company?.active)) { audit(req, u, u.company_id, "Login blocked", "Account or company is inactive"); fail(403, "This account is inactive. Contact the website owner."); }
  const token = newToken();
  run("DELETE FROM sessions WHERE expires<?", Date.now());
  run("INSERT INTO sessions(token,user_id,expires,seen) VALUES(?,?,?,?)", sha(token), u.id, Date.now() + SESSION_HOURS * 3600000, Date.now());
  audit(req, u, u.company_id, "Login");
  res.setHeader("Set-Cookie", cookie(req, token, SESSION_HOURS * 3600));
  return profile(u);
}, 10000);

route("GET", "/api/me", "any", ({ user }) => profile(user));
route("POST", "/api/logout", "any", ({ req, res, user }) => {
  run("DELETE FROM sessions WHERE token=?", sha(cookieOf(req)));
  audit(req, user, user.company_id, "Logout");
  res.setHeader("Set-Cookie", cookie(req, "", 0));
  return { ok: true };
});
route("POST", "/api/password", "any", async ({ req, user, body }) => {
  if (!await verifyPassword(str(body.current, 200), user.password)) fail(400, "Current password is wrong");
  checkPassword(body.next);
  if (body.next === body.current) fail(400, "New password must be different");
  run("UPDATE users SET password=?, must_change=0 WHERE id=?", await hashPassword(body.next), user.id);
  endSessions(user.id, sha(cookieOf(req)));
  audit(req, user, user.company_id, "Password changed");
  return { ok: true };
});

/* Super admin: companies */
route("GET", "/api/companies", "super", () => all("SELECT c.*, (SELECT COUNT(*) FROM users u WHERE u.company_id=c.id) AS users FROM companies c ORDER BY c.name")
  .map(c => ({ ...publicCompany(c), users: c.users })));
route("POST", "/api/companies", "super", ({ req, user, body }) => {
  const f = companyFields(body);
  try {
    const id = Number(run("INSERT INTO companies(name,code,logo,active,created_at) VALUES(?,?,?,1,?)", f.name, f.code, f.logo, now()).lastInsertRowid);
    audit(req, user, id, "Company created", `${f.name} (${f.code})`);
    return { id };
  } catch (e) { if (duplicate(e)) fail(409, "This establishment code already exists"); throw e; }
});
route("PUT", "/api/companies/(\\d+)", "super", ({ req, user, body, id }) => {
  const c = needCompany(id), f = companyFields({ ...c, ...body }), active = body.active === undefined ? c.active : body.active ? 1 : 0;
  try { run("UPDATE companies SET name=?, code=?, logo=?, active=? WHERE id=?", f.name, f.code, f.logo, active, id); }
  catch (e) { if (duplicate(e)) fail(409, "This establishment code already exists"); throw e; }
  if (!active) run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE company_id=?)", id);
  audit(req, user, id, active === c.active ? "Company updated" : active ? "Company activated" : "Company deactivated", f.name);
  return { ok: true };
});

/* Super admin: users */
route("GET", "/api/users", "super", () => all("SELECT u.id,u.username,u.name,u.role,u.active,u.company_id AS companyId,c.name AS company,u.must_change AS mustChange FROM users u JOIN companies c ON c.id=u.company_id ORDER BY c.name,u.username"));
route("POST", "/api/users", "super", async ({ req, user, body }) => {
  const c = needCompany(Number(body.companyId)), username = str(body.username, 80).trim(), name = str(body.name, 120).trim(), role = body.role;
  if (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) fail(400, "Username must be 3 to 60 letters, numbers, . _ @ or -");
  if (!["admin", "view"].includes(role)) fail(400, "Choose Admin or View rights");
  const hash = await hashPassword(checkPassword(body.password));
  try { run("INSERT INTO users(username,name,role,company_id,password,active,must_change,created_at) VALUES(?,?,?,?,?,1,1,?)", username, name, role, c.id, hash, now()); }
  catch (e) { if (duplicate(e)) fail(409, "This username is already taken"); throw e; }
  audit(req, user, c.id, "User created", `${username} (${role})`);
  return { ok: true };
});
route("PUT", "/api/users/(\\d+)", "super", ({ req, user, body, id }) => {
  const u = needUser(id), role = ["admin", "view"].includes(body.role) ? body.role : u.role, active = body.active === undefined ? u.active : body.active ? 1 : 0;
  run("UPDATE users SET role=?, active=? WHERE id=?", role, active, id);
  if (!active) endSessions(id);
  audit(req, user, u.company_id, "User updated", `${u.username}: ${role}, ${active ? "active" : "inactive"}`);
  return { ok: true };
});
route("POST", "/api/users/(\\d+)/password", "super", async ({ req, user, body, id }) => {
  const u = needUser(id);
  run("UPDATE users SET password=?, must_change=1 WHERE id=?", await hashPassword(checkPassword(body.password)), id);
  endSessions(id);
  attempts.clear();
  audit(req, user, u.company_id, "Password reset", u.username);
  return { ok: true };
});

/* Super admin: ECR filing status across all companies */
function filedReport(from, to) {
  const ok = /^\d{4}-(0[1-9]|1[0-2])$/;
  if (!ok.test(from) || !ok.test(to) || from > to) fail(400, "Choose a valid wage month range");
  const months = [];
  for (let [y, m] = from.split("-").map(Number); ; m === 12 ? (y++, m = 1) : m++) {
    const s = `${y}-${String(m).padStart(2, "0")}`;
    if (s > to) break;
    months.push(s);
    if (months.length > 24) fail(400, "Choose at most 24 months");
  }
  const rows = [];
  for (const c of all("SELECT * FROM companies ORDER BY name")) {
    const filing = readPart(c.id, "filing", {});
    for (const month of months) {
      let any = false;
      const base = { companyId: c.id, company: c.name, code: c.code, active: !!c.active, month };
      for (const type of PF.TYPES) {
        const f = filing[`${month}|${type}`] || emptyFiling();
        const snap = f.status === "Filed" ? q("SELECT members FROM filed WHERE company_id=? AND month=? AND type=?", c.id, month, type) : null;
        const members = snap ? JSON.parse(snap.members) : itemsOf(c.id, month, type).items.map(x => ({ code: x.e.code, total: PF.totalOf(x.c) }));
        if (!members.length && f.status !== "Filed") continue;
        any = true;
        rows.push({ ...base, type, status: f.status, members: members.length, total: members.reduce((s, x) => s + x.total, 0), filingDate: f.filingDate, paymentDate: f.paymentDate, trrn: f.trrn, challanAmount: f.challanAmount });
      }
      if (!any) rows.push({ ...base, type: "-", status: "No data", members: 0, total: 0, filingDate: "", paymentDate: "", trrn: "", challanAmount: "" });
    }
  }
  return rows;
}
route("GET", "/api/admin/filed", "super", ({ url }) => filedReport(url.searchParams.get("from") || "", url.searchParams.get("to") || ""));
route("GET", "/api/admin/filed/members", "super", ({ req, user, url }) => {
  const rows = filedReport(url.searchParams.get("from") || "", url.searchParams.get("to") || "").filter(r => r.status === "Filed");
  const out = [];
  for (const r of rows) {
    const snap = q("SELECT members FROM filed WHERE company_id=? AND month=? AND type=?", r.companyId, r.month, r.type);
    for (const m of snap ? JSON.parse(snap.members) : []) out.push({ ...m, company: r.company, establishment: r.code, month: r.month, type: r.type, trrn: r.trrn });
  }
  audit(req, user, null, "Downloaded filed member report", `${url.searchParams.get("from")} to ${url.searchParams.get("to")}`);
  return out;
});
route("GET", "/api/admin/filed/ecr", "super", ({ req, user, url }) => {
  const cid = Number(url.searchParams.get("company")), month = url.searchParams.get("month"), type = url.searchParams.get("type"), c = needCompany(cid);
  const snap = q("SELECT ecr FROM filed WHERE company_id=? AND month=? AND type=?", cid, month, type) || fail(404, "No filed ECR for this selection");
  audit(req, user, cid, "Downloaded filed ECR", `${type} ${month}`);
  return { filename: `${c.code.replace(/\W/g, "_")}_ECR_${type}_${month}.txt`, text: snap.ecr };
});

/* Super admin: audit log */
route("GET", "/api/audit", "super", ({ url }) => {
  const p = url.searchParams, where = [], args = [];
  if (p.get("company")) { where.push("company_id=?"); args.push(Number(p.get("company"))); }
  if (p.get("user")) { where.push("username LIKE ? ESCAPE '\\'"); args.push(`%${p.get("user").replace(/[\\%_]/g, "\\$&")}%`); }
  // Dates are chosen in Indian time.
  if (isoDate(p.get("from"))) { where.push("date(at,'+330 minutes')>=?"); args.push(p.get("from")); }
  if (isoDate(p.get("to"))) { where.push("date(at,'+330 minutes')<=?"); args.push(p.get("to")); }
  return all(`SELECT at,username,role,company_name AS company,action,detail,ip FROM audit ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT 20000`, ...args);
});

/* Company data. The company id in the address is checked against the signed-in user before these run. */
const C = "/api/c/(\\d+)";
route("GET", `${C}/info`, "read", ({ id }) => publicCompany(needCompany(id)));
route("GET", `${C}/data`, "read", ({ req, user, id, url }) => {
  needCompany(id);
  const fy = Number(url.searchParams.get("fy"));
  if (!Number.isInteger(fy) || fy < 2000 || fy > 2100) fail(400, "Choose a financial year");
  if (url.searchParams.get("open")) audit(req, user, id, "Opened company", PF.fyLabel(fy));
  return companyData(id, PF.fyMonths(fy));
});
route("PUT", `${C}/data`, "write", ({ req, user, id, body }) => {
  needCompany(id);
  const parts = Object.entries(body.parts || {});
  if (!parts.length) fail(400, "Nothing to save");
  return transaction(() => {
    const filing = readPart(id, "filing", {}), ver = nextVer(id), versions = {}, notes = [];
    for (const [k, p] of parts) {
      const m = WAGE_KEY.exec(k);
      if (m && filing[`${m[2]}|${m[4]}`]?.status === "Filed") fail(423, `${m[4]} ${m[2]} is marked Filed. Set it to Draft on the ECR page before changing its wages.`);
      const held = q("SELECT ver FROM kv WHERE company_id=? AND k=?", id, k)?.ver || 0;
      if (held !== (p.ver || 0)) fail(409, "Another user changed this data. It has been reloaded; please repeat your change.");
      const v = clean(k, p.v);
      writePart(id, k, v, ver); versions[k] = ver;
      if (k === "employees") notes.push(`Employee master saved (${v.length} employees)`);
      else if (k === "settings") notes.push("Configuration saved");
      else if (m?.[1] === "wages") notes.push(`${m[4]} wages ${m[2]} saved (${v.length} rows)`);
    }
    if (notes.length) audit(req, user, id, "Data changed", notes.join("; "));
    return { versions };
  });
}, 40e6);
route("POST", `${C}/filing`, "write", ({ req, user, id, body }) => {
  needCompany(id);
  const month = str(body.month, 7), type = str(body.type, 12), k = `${month}|${type}`;
  if (!WAGE_KEY.test(`wages|${k}`)) fail(400, "Invalid month or wage type");
  const f = cleanFiling(body);
  if (f.status === "Filed") {
    if (!f.filingDate || !f.paymentDate || !f.trrn) fail(400, "For Filed status, enter filing date, payment date and TRRN");
    const { items, checks } = itemsOf(id, month, type);
    if (!items.length) fail(400, "There are no wage records to file for this month and type");
    if (checks.unmarked.length) fail(400, "Fix the superannuation check before marking this ECR Filed");
  }
  return transaction(() => {
    const filing = readPart(id, "filing", {}), was = filing[k]?.status || "Draft", ver = nextVer(id);
    filing[k] = f;
    writePart(id, "filing", filing, ver);
    if (f.status !== "Filed") run("DELETE FROM filed WHERE company_id=? AND month=? AND type=?", id, month, type);
    else if (was !== "Filed") snapshot(id, month, type, user.username); // editing TRRN details keeps the frozen ECR
    audit(req, user, id, "Filing saved", `${type} ${month}: ${f.status}${f.trrn ? ", TRRN " + f.trrn : ""}`);
    return { filing: f };
  });
});
route("GET", `${C}/filed`, "read", ({ id, url }) =>
  q("SELECT ecr FROM filed WHERE company_id=? AND month=? AND type=?", id, url.searchParams.get("month"), url.searchParams.get("type")) || fail(404, "No filed ECR for this selection"));
route("GET", `${C}/backup`, "read", ({ req, user, id }) => { needCompany(id); audit(req, user, id, "Downloaded backup"); return companyData(id).data; });
route("POST", `${C}/backup`, "write", ({ req, user, id, body }) => {
  needCompany(id);
  if (!Array.isArray(body.employees) || !body.wages || !body.settings) fail(400, "Invalid backup file");
  replaceCompanyData(id, body, user.username);
  audit(req, user, id, "Backup imported", `${body.employees.length} employees`);
  return { ok: true };
}, 80e6);
route("POST", `${C}/reset`, "write", ({ req, user, id }) => { needCompany(id); replaceCompanyData(id, null); audit(req, user, id, "Company data reset"); return { ok: true }; });
/* Downloads are made in the browser, which reports them here for the audit log. */
route("POST", `${C}/activity`, "read", ({ req, user, id, body }) => { needCompany(id); audit(req, user, id, "Downloaded file", str(body.file, 160)); return { ok: true }; });

/* ---------- Server ---------- */
const STATIC = { "/": ["index.html", "text/html"], "/index.html": ["index.html", "text/html"], "/styles.css": ["styles.css", "text/css"], "/app.js": ["app.js", "text/javascript"], "/admin.js": ["admin.js", "text/javascript"], "/calc.js": ["calc.js", "text/javascript"] };

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (!url.pathname.startsWith("/api/")) {
    const file = STATIC[url.pathname];
    if (!file || !["GET", "HEAD"].includes(req.method)) return send(req, res, 404, "Not found", "text/plain; charset=utf-8");
    return send(req, res, 200, fs.readFileSync(path.join(__dirname, "public", file[0])), `${file[1]}; charset=utf-8`);
  }
  let match;
  const r = routes.find(x => x.method === req.method && (match = x.re.exec(url.pathname)));
  if (!r) fail(404, "Not found");
  if (req.method !== "GET" && req.headers["x-requested-with"] !== "pf") fail(403, "Request blocked");
  const id = match[1] ? Number(match[1]) : undefined;
  let user = null;
  if (r.who !== "public") {
    user = currentUser(req) || fail(401, "Please sign in");
    if (user.must_change && !["/api/me", "/api/password", "/api/logout"].includes(url.pathname)) fail(403, "Change your password first");
    if (r.who === "super" && user.role !== "super") fail(403, "Only the super admin can do this");
    if (["read", "write"].includes(r.who) && user.role !== "super") {
      if (user.company_id !== id) fail(403, "You do not have access to this company");
      if (r.who === "write" && user.role !== "admin") fail(403, "Your account has view rights only");
    }
  }
  const body = req.method === "GET" ? {} : await readBody(req, r.limit);
  send(req, res, 200, await r.handler({ req, res, url, user, body, id }));
}

const server = http.createServer((req, res) => handle(req, res).catch(e => {
  if (!(e instanceof HttpError)) console.error(e);
  if (!res.headersSent) send(req, res, e.status || 500, { error: e instanceof HttpError ? e.message : "Server error" });
}));
server.listen(PORT, process.env.HOST || undefined, () => console.log(`PF Automation running on http://localhost:${server.address().port}`));
