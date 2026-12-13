"use strict";
/* PF calculation rules. Used by the browser and by the server, so both always give the same figures. */
(function (root) {
  const SUPER_AGE = 58, TYPES = ["Regular", "Arrears", "Supplement"];
  const DEFAULTS = { mpfRate: 12, epsRate: 8.33, adminRate: 0.5, edliRate: 0.5, epsCeiling: 15000, edliCeiling: 15000 };
  const r = v => Math.round(v);
  const lc = s => String(s ?? "").trim().toLowerCase();

  /* True when the 58th birthday falls on or before the last day of the wage month. */
  function reached58(dob, month) {
    if (!dob || !month) return false;
    const [y, m, d] = dob.split("-").map(Number), [wy, wm] = month.split("-").map(Number);
    return Date.UTC(y + SUPER_AGE, m - 1, d) <= Date.UTC(wy, wm, 0);
  }
  /* Pension stops only for employees ticked YES. A date of birth, when present, must also confirm age 58. */
  const isSuper = (e, month) => e.superannuated && (!e.dob || reached58(e.dob, month));
  const remarkFor = (e, month) => isSuper(e, month) ? "Superannuated" : "";
  const getsPension = (e, month) => e.pension && !isSuper(e, month);

  function calcRegular(w, e, month, s) {
    const pens = getsPension(e, month), pf = r(w.pf), mpf = r(pf * s.mpfRate / 100),
      epsW = pens ? Math.min(pf, s.epsCeiling) : 0, eps = pens ? r(epsW * s.epsRate / 100) : 0,
      cpf = mpf - eps, employee = mpf + r(w.vpf), edliW = Math.min(pf, s.edliCeiling),
      admin = r(pf * s.adminRate / 100), edli = r(edliW * s.edliRate / 100);
    return { pf, mpf, epsW, eps, cpf, employee, edliW, admin, edli };
  }
  function calcArrear(w, e, month, s) {
    const pens = getsPension(e, month), epf = r(w.arrearEpf),
      epsW = pens ? Math.min(r(w.arrearEps), s.epsCeiling) : 0, edliW = Math.min(r(w.arrearEdli), s.edliCeiling),
      employee = r(epf * s.mpfRate / 100), eps = pens ? r(epsW * s.epsRate / 100) : 0, cpf = employee - eps;
    return { epf, epsW, edliW, employee, eps, cpf, admin: r(epf * s.adminRate / 100), edli: r(edliW * s.edliRate / 100) };
  }
  const indexEmployees = list => new Map(list.map(e => [lc(e.code), e]));
  function buildItems(rows, index, month, type, settings) {
    const out = [];
    for (const w of rows) {
      const e = index.get(lc(w.code));
      if (e) out.push({ w, e, type, c: type === "Arrears" ? calcArrear(w, e, month, settings) : calcRegular(w, e, month, settings), remarks: remarkFor(e, month) });
    }
    return out;
  }
  const totalOf = c => c.employee + c.eps + c.cpf + c.admin + c.edli;
  function lineFor({ w, e, c }, t) {
    return t === "Arrears"
      ? [e.uan, e.name, c.epf, c.epsW, c.edliW, c.employee, c.cpf, c.eps].join("#~#")
      : [e.uan, e.name, r(w.gross), c.pf, c.epsW, c.edliW, c.employee, c.eps, c.cpf, r(w.ncp), r(w.refund)].join("#~#");
  }
  /* Superannuation checks run before an ECR is downloaded or marked Filed. */
  function runChecks(rows, index, month) {
    const res = { unmarked: [], early: [], noDob: [], missing: 0 };
    for (const w of rows) {
      const e = index.get(lc(w.code));
      if (!e) { res.missing++; continue; }
      if (!e.superannuated && reached58(e.dob, month)) res.unmarked.push(e);
      else if (e.superannuated && e.dob && !reached58(e.dob, month)) res.early.push(e);
      if (!e.dob) res.noDob.push(e);
    }
    return res;
  }
  /* Financial year runs April to March. fy is the starting calendar year. */
  const fyMonths = fy => Array.from({ length: 12 }, (_, i) => `${i < 9 ? fy : fy + 1}-${String((i + 3) % 12 + 1).padStart(2, "0")}`);
  const fyLabel = fy => `FY ${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
  const fyOf = month => { const [y, m] = month.split("-").map(Number); return m >= 4 ? y : y - 1; };

  const api = { SUPER_AGE, TYPES, DEFAULTS, reached58, isSuper, remarkFor, calcRegular, calcArrear, indexEmployees, buildItems, totalOf, lineFor, runChecks, fyMonths, fyLabel, fyOf };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PF = api;
})(this);
