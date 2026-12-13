"use strict";
/* Runs everything inside the browser: sign-in, companies, users, data and audit log. Nothing is sent anywhere.
   The sign-in keeps users apart on a shared screen; it is not protection against someone skilled with this computer. */
(function () {
  const SESSION = "pfUser";
  /* Temporary first password is stored only as a salted hash. */
  const FIRST = "d3e4ac6f5297958fff2f6a7cfe75b712:5209fef7d3f87c7e16b82a4b8324f13e3e47e66e0d13fe0cc456a84d16433880";
  let idb = null, store = new Map(), dirty = new Set(), rev = 0, sessionUser = null, queue = Promise.resolve();

  const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
  const now = () => new Date().toISOString();
  const done = tx => new Promise((ok, bad) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => bad(tx.error); });
  const request = r => new Promise((ok, bad) => { r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });

  /* ---------- Storage ---------- */
  const get = (k, dflt) => store.has(k) ? store.get(k) : dflt;
  const put = (k, v) => { store.set(k, v); dirty.add(k); };
  const del = k => { store.delete(k); dirty.add(k); };
  async function sync() {
    if (!idb) {
      const q = indexedDB.open("pfMultiCompany", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("kv");
      idb = await request(q);
    }
    const stored = await request(idb.transaction("kv").objectStore("kv").get("rev"));
    if (stored !== undefined && stored === rev) return;
    const s = idb.transaction("kv").objectStore("kv");
    const [keys, values] = await Promise.all([request(s.getAllKeys()), request(s.getAll())]);
    store = new Map(keys.map((k, i) => [k, values[i]]));
    rev = store.get("rev") || 0;
    if (!store.has("users")) {
      put("companies", []); put("audit", []);
      put("users", [{ id: 1, username: "superadmin", name: "Super Admin", role: "super", companyId: null, password: FIRST, active: true, mustChange: false }]);
      await commit();
    }
  }
  async function commit() {
    if (!dirty.size) return;
    put("rev", rev + 1);
    const tx = idb.transaction("kv", "readwrite"), s = tx.objectStore("kv");
    dirty.forEach(k => store.has(k) ? s.put(store.get(k), k) : s.delete(k));
    try { await done(tx); rev++; dirty.clear(); }
    catch (e) { dirty.clear(); rev = -1; fail(500, "Could not save. Check free disk space."); }
  }

  /* ---------- Passwords ---------- */
  const hex = b => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join("");
  const unhex = s => new Uint8Array(s.match(/../g).map(x => parseInt(x, 16)));
  async function derive(password, salt) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 150000 }, key, 256));
  }
  const hashPassword = async p => { const salt = crypto.getRandomValues(new Uint8Array(16)); return `${hex(salt)}:${await derive(p, salt)}`; };
  const verify = async (p, stored) => { const [salt, hash] = stored.split(":"); return await derive(p, unhex(salt)) === hash; };
  function checkPassword(p) {
    if (typeof p !== "string" || p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) fail(400, "Password needs at least 8 characters, with letters and numbers");
    return p;
  }

  /* ---------- Common ---------- */
  const users = () => get("users"), companies = () => get("companies");
  const company = id => companies().find(c => c.id === id) || fail(404, "Company not found");
  const nextId = list => list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const publicCompany = c => ({ id: c.id, name: c.name, code: c.code, logo: c.logo, active: c.active });
  const profile = u => ({ user: { id: u.id, username: u.username, name: u.name, role: u.role, mustChange: u.mustChange }, company: u.companyId ? publicCompany(company(u.companyId)) : null });
  function audit(user, companyId, action, detail = "") {
    const list = get("audit");
    list.push({ at: now(), username: user?.username || "", role: user?.role || "", companyId: companyId || null, company: companies().find(c => c.id === companyId)?.name || "", action, detail: String(detail).slice(0, 500) });
    put("audit", list.slice(-20000));
  }
  function currentUser() {
    try { sessionUser = Number(sessionStorage.getItem(SESSION)) || sessionUser; } catch (e) { }
    const u = users().find(x => x.id === sessionUser);
    if (!u || !u.active || (u.role !== "super" && !company(u.companyId).active)) return null;
    return u;
  }
  function setSession(id) { sessionUser = id; try { id ? sessionStorage.setItem(SESSION, id) : sessionStorage.removeItem(SESSION); } catch (e) { } }

  /* ---------- Company data ---------- */
  const WAGE_KEY = /^(wages|rejected)\|(\d{4}-(0[1-9]|1[0-2]))\|(Regular|Arrears|Supplement)$/;
  const part = (cid, k) => `c|${cid}|${k}`;
  const snapKey = (cid, month, type) => `f|${cid}|${month}|${type}`;
  const read = (cid, k, dflt) => get(part(cid, k), { v: dflt }).v;
  const partNames = cid => [...store.keys()].filter(k => k.startsWith(`c|${cid}|`)).map(k => k.slice(`c|${cid}|`.length));
  const settingsOf = cid => ({ ...PF.DEFAULTS, ...read(cid, "settings", {}) });
  const nextVer = cid => partNames(cid).reduce((m, k) => Math.max(m, get(part(cid, k)).ver), 0) + 1;
  function itemsOf(cid, month, type) {
    const index = PF.indexEmployees(read(cid, "employees", [])), rows = read(cid, `wages|${month}|${type}`, []);
    return { items: PF.buildItems(rows, index, month, type, settingsOf(cid)), checks: PF.runChecks(rows, index, month) };
  }
  const memberOf = x => ({ code: x.e.code, name: x.e.name, uan: x.e.uan, sbu: x.e.sbu, employee: x.c.employee, cpf: x.c.cpf, eps: x.c.eps, admin: x.c.admin, edli: x.c.edli, total: PF.totalOf(x.c), remarks: x.remarks });
  /* What was filed is frozen, so later master or rate changes do not alter a filed ECR. */
  function snapshot(cid, month, type) {
    const { items } = itemsOf(cid, month, type);
    put(snapKey(cid, month, type), { ecr: items.map(x => PF.lineFor(x, type)).join("\r\n") + "\r\n", members: items.map(memberOf) });
  }
  function companyData(cid, months) {
    const data = { employees: [], settings: { ...PF.DEFAULTS }, filing: {}, masterRejected: [], wages: {}, rejected: {} }, versions = {};
    for (const k of partNames(cid)) {
      const m = WAGE_KEY.exec(k);
      if (m && months && !months.includes(m[2])) continue;
      const { v, ver } = get(part(cid, k));
      versions[k] = ver;
      if (!m) data[k] = v;
      else if (m[1] === "wages") (data.wages[m[2]] ||= {})[m[4]] = v;
      else data.rejected[`${m[2]}|${m[4]}`] = v;
    }
    return { data, versions };
  }
  function replaceCompanyData(cid, backup) {
    const ver = nextVer(cid);
    partNames(cid).forEach(k => del(part(cid, k)));
    [...store.keys()].filter(k => k.startsWith(`f|${cid}|`)).forEach(del);
    if (!backup) return;
    const set = (k, v) => put(part(cid, k), { v, ver });
    set("employees", backup.employees); set("settings", backup.settings); set("masterRejected", backup.masterRejected || []);
    for (const [month, byType] of Object.entries(backup.wages))
      for (const [type, rows] of Object.entries(Array.isArray(byType) ? { Regular: byType } : byType)) set(`wages|${month}|${type}`, rows);
    for (const [k, rows] of Object.entries(backup.rejected || {})) set(`rejected|${k}`, rows);
    set("filing", backup.filing || {});
    for (const [k, f] of Object.entries(backup.filing || {})) if (f.status === "Filed") snapshot(cid, ...k.split("|"));
  }

  /* ---------- Reports ---------- */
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
    for (const c of [...companies()].sort((a, b) => a.name.localeCompare(b.name))) {
      const filing = read(c.id, "filing", {});
      for (const month of months) {
        let any = false;
        const base = { companyId: c.id, company: c.name, code: c.code, active: c.active, month };
        for (const type of PF.TYPES) {
          const f = filing[`${month}|${type}`] || { status: "Draft", filingDate: "", paymentDate: "", trrn: "", challanAmount: "" };
          const snap = f.status === "Filed" ? get(snapKey(c.id, month, type)) : null;
          const members = snap ? snap.members : itemsOf(c.id, month, type).items.map(memberOf);
          if (!members.length && f.status !== "Filed") continue;
          any = true;
          rows.push({ ...base, type, status: f.status, members: members.length, total: members.reduce((s, x) => s + x.total, 0), filingDate: f.filingDate, paymentDate: f.paymentDate, trrn: f.trrn, challanAmount: f.challanAmount });
        }
        if (!any) rows.push({ ...base, type: "-", status: "No data", members: 0, total: 0, filingDate: "", paymentDate: "", trrn: "", challanAmount: "" });
      }
    }
    return rows;
  }

  /* ---------- Requests from the screens ---------- */
  function companyFields(body) {
    const name = String(body.name || "").trim(), code = String(body.code || "").trim().toUpperCase(), logo = String(body.logo || "");
    if (!name) fail(400, "Company name is required");
    if (!/^[A-Z0-9\/\-]{5,30}$/.test(code)) fail(400, "Establishment code must be 5 to 30 letters, numbers, / or -");
    if (logo && !/^data:image\/(png|jpeg|webp);base64,/.test(logo)) fail(400, "Logo must be a PNG, JPG or WebP image");
    return { name, code, logo };
  }
  const uniqueCode = (code, id) => { if (companies().some(c => c.code === code && c.id !== id)) fail(409, "This establishment code already exists"); };

  async function handle(method, address, body) {
    const url = new URL(address, "http://local"), path = url.pathname, p = url.searchParams, route = `${method} ${path}`;
    if (route === "POST /api/login") {
      const name = String(body.username || "").trim().toLowerCase(), u = users().find(x => x.username.toLowerCase() === name);
      if (!u || !await verify(String(body.password || ""), u.password)) { audit(u || { username: body.username }, u?.companyId, "Login failed"); await commit(); fail(401, "Wrong username or password"); }
      if (!u.active || (u.role !== "super" && !company(u.companyId).active)) fail(403, "This account is inactive. Contact the website owner.");
      setSession(u.id); audit(u, u.companyId, "Login");
      return profile(u);
    }
    const user = currentUser() || fail(401, "Please sign in");
    if (route === "GET /api/me") return profile(user);
    if (route === "POST /api/logout") { audit(user, user.companyId, "Logout"); setSession(null); return { ok: true }; }
    if (route === "POST /api/password") {
      if (!await verify(String(body.current || ""), user.password)) fail(400, "Current password is wrong");
      checkPassword(body.next);
      if (body.next === body.current) fail(400, "New password must be different");
      user.password = await hashPassword(body.next); user.mustChange = false; put("users", users()); audit(user, user.companyId, "Password changed");
      return { ok: true };
    }

    const inCompany = /^\/api\/c\/(\d+)\/(\w+)$/.exec(path);
    if (inCompany) {
      const id = Number(inCompany[1]), action = `${method} ${inCompany[2]}`;
      if (user.role !== "super" && user.companyId !== id) fail(403, "You do not have access to this company");
      company(id);
      if (["PUT data", "POST filing", "POST backup", "POST reset"].includes(action) && user.role === "view") fail(403, "Your account has view rights only");
      if (action === "GET data") {
        if (p.get("open")) audit(user, id, "Opened company", PF.fyLabel(Number(p.get("fy"))));
        return companyData(id, PF.fyMonths(Number(p.get("fy"))));
      }
      if (action === "PUT data") {
        const parts = Object.entries(body.parts), filing = read(id, "filing", {}), ver = nextVer(id), versions = {}, notes = [];
        for (const [k, x] of parts) {
          const m = WAGE_KEY.exec(k);
          if (m && filing[`${m[2]}|${m[4]}`]?.status === "Filed") fail(423, `${m[4]} ${m[2]} is marked Filed. Set it to Draft on the ECR page before changing its wages.`);
          if ((get(part(id, k))?.ver || 0) !== x.ver) fail(409, "This data was changed in another window. It has been reloaded; please repeat your change.");
        }
        for (const [k, x] of parts) {
          put(part(id, k), { v: structuredClone(x.v), ver }); versions[k] = ver;
          const m = WAGE_KEY.exec(k);
          if (k === "employees") notes.push(`Employee master saved (${x.v.length} employees)`);
          else if (k === "settings") notes.push("Configuration saved");
          else if (m?.[1] === "wages") notes.push(`${m[4]} wages ${m[2]} saved (${x.v.length} rows)`);
        }
        if (notes.length) audit(user, id, "Data changed", notes.join("; "));
        return { versions };
      }
      if (action === "POST filing") {
        const { month, type } = body, k = `${month}|${type}`;
        if (!WAGE_KEY.test(`wages|${k}`)) fail(400, "Invalid month or wage type");
        const f = { status: body.status === "Filed" ? "Filed" : "Draft", filingDate: body.filingDate || "", paymentDate: body.paymentDate || "", trrn: String(body.trrn || "").trim(), challanAmount: body.challanAmount ?? "" };
        if (f.status === "Filed") {
          if (!f.filingDate || !f.paymentDate || !f.trrn) fail(400, "For Filed status, enter filing date, payment date and TRRN");
          const { items, checks } = itemsOf(id, month, type);
          if (!items.length) fail(400, "There are no wage records to file for this month and type");
          if (checks.unmarked.length) fail(400, "Fix the superannuation check before marking this ECR Filed");
        }
        const filing = { ...read(id, "filing", {}) }, was = filing[k]?.status || "Draft";
        filing[k] = f;
        put(part(id, "filing"), { v: filing, ver: nextVer(id) });
        if (f.status !== "Filed") del(snapKey(id, month, type));
        else if (was !== "Filed") snapshot(id, month, type);
        audit(user, id, "Filing saved", `${type} ${month}: ${f.status}${f.trrn ? ", TRRN " + f.trrn : ""}`);
        return { filing: f };
      }
      if (action === "GET filed") return get(snapKey(id, p.get("month"), p.get("type"))) || fail(404, "No filed ECR for this selection");
      if (action === "GET backup") { audit(user, id, "Downloaded backup"); return companyData(id).data; }
      if (action === "POST backup") {
        if (!Array.isArray(body.employees) || !body.wages || !body.settings) fail(400, "Invalid backup file");
        if (body.employees.length > 50000) fail(400, "Employee limit reached");
        replaceCompanyData(id, structuredClone(body)); audit(user, id, "Backup imported", `${body.employees.length} employees`);
        return { ok: true };
      }
      if (action === "POST reset") { replaceCompanyData(id, null); audit(user, id, "Company data reset"); return { ok: true }; }
      if (action === "POST activity") { audit(user, id, "Downloaded file", body.file); return { ok: true }; }
      fail(404, "Not found");
    }

    if (user.role !== "super") fail(403, "Only the super admin can do this");
    if (route === "GET /api/companies") return companies().map(c => ({ ...publicCompany(c), users: users().filter(u => u.companyId === c.id).length })).sort((a, b) => a.name.localeCompare(b.name));
    if (route === "POST /api/companies") {
      const f = companyFields(body), id = nextId(companies()); uniqueCode(f.code, id);
      put("companies", [...companies(), { id, ...f, active: true }]); audit(user, id, "Company created", `${f.name} (${f.code})`);
      return { id };
    }
    let match;
    if ((match = /^\/api\/companies\/(\d+)$/.exec(path)) && method === "PUT") {
      const c = company(Number(match[1])), f = companyFields({ ...c, ...body }); uniqueCode(f.code, c.id);
      const was = c.active;
      Object.assign(c, f, { active: body.active === undefined ? c.active : !!body.active }); put("companies", companies());
      audit(user, c.id, c.active === was ? "Company updated" : c.active ? "Company activated" : "Company deactivated", c.name);
      return { ok: true };
    }
    if (route === "GET /api/users") return users().filter(u => u.role !== "super").map(u => ({ id: u.id, username: u.username, name: u.name, role: u.role, active: u.active, companyId: u.companyId, company: company(u.companyId).name }))
      .sort((a, b) => a.company.localeCompare(b.company) || a.username.localeCompare(b.username));
    if (route === "POST /api/users") {
      const c = company(body.companyId), username = String(body.username || "").trim();
      if (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) fail(400, "Username must be 3 to 60 letters, numbers, . _ @ or -");
      if (!["admin", "view"].includes(body.role)) fail(400, "Choose Admin or View rights");
      const password = await hashPassword(checkPassword(body.password));
      if (users().some(u => u.username.toLowerCase() === username.toLowerCase())) fail(409, "This username is already taken");
      put("users", [...users(), { id: nextId(users()), username, name: String(body.name || "").trim(), role: body.role, companyId: c.id, password, active: true, mustChange: true }]);
      audit(user, c.id, "User created", `${username} (${body.role})`);
      return { ok: true };
    }
    if ((match = /^\/api\/users\/(\d+)(\/password)?$/.exec(path))) {
      const u = users().find(x => x.id === Number(match[1]) && x.role !== "super") || fail(404, "User not found");
      if (match[2]) { u.password = await hashPassword(checkPassword(body.password)); u.mustChange = true; audit(user, u.companyId, "Password reset", u.username); }
      else {
        if (["admin", "view"].includes(body.role)) u.role = body.role;
        if (body.active !== undefined) u.active = !!body.active;
        audit(user, u.companyId, "User updated", `${u.username}: ${u.role}, ${u.active ? "active" : "inactive"}`);
      }
      put("users", users());
      return { ok: true };
    }
    if (route === "GET /api/admin/filed") return filedReport(p.get("from"), p.get("to"));
    if (route === "GET /api/admin/filed/members") {
      audit(user, null, "Downloaded filed member report", `${p.get("from")} to ${p.get("to")}`);
      return filedReport(p.get("from"), p.get("to")).filter(r => r.status === "Filed")
        .flatMap(r => get(snapKey(r.companyId, r.month, r.type)).members.map(m => ({ ...m, company: r.company, establishment: r.code, month: r.month, type: r.type, trrn: r.trrn })));
    }
    if (route === "GET /api/admin/filed/ecr") {
      const c = company(Number(p.get("company"))), snap = get(snapKey(c.id, p.get("month"), p.get("type"))) || fail(404, "No filed ECR for this selection");
      audit(user, c.id, "Downloaded filed ECR", `${p.get("type")} ${p.get("month")}`);
      return { filename: `${c.code.replace(/\W/g, "_")}_ECR_${p.get("type")}_${p.get("month")}.txt`, text: snap.ecr };
    }
    if (route === "GET /api/audit") {
      const day = at => new Date(Date.parse(at) + 330 * 60000).toISOString().slice(0, 10), name = (p.get("user") || "").toLowerCase();
      return get("audit").filter(x => (!p.get("company") || x.companyId === Number(p.get("company"))) && x.username.toLowerCase().includes(name) &&
        (!p.get("from") || day(x.at) >= p.get("from")) && (!p.get("to") || day(x.at) <= p.get("to"))).reverse();
    }
    fail(404, "Not found");
  }

  /* One request at a time, also across tabs, so windows cannot overwrite each other. */
  window.localApi = function (method, address, body) {
    const work = async () => {
      await sync();
      const result = await handle(method, address, body);
      await commit();
      return result === undefined ? result : structuredClone(result);
    };
    const guarded = () => navigator.locks ? navigator.locks.request("pfData", work) : work();
    const job = queue.then(guarded);
    queue = job.catch(() => { });
    return job;
  };
})();
