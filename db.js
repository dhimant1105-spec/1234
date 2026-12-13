"use strict";
/* Database (SQLite, built into Node) and password handling. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { DatabaseSync } = require("node:sqlite");
const scrypt = promisify(crypto.scrypt);

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const derive = (password, salt) => scrypt(password, salt, 64);
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}
async function verifyPassword(password, stored) {
  const [salt, hash] = (stored || `${"0".repeat(32)}:${"0".repeat(128)}`).split(":");
  return crypto.timingSafeEqual(await derive(password, Buffer.from(salt, "hex")), Buffer.from(hash, "hex")) && !!stored;
}
const hashSync = password => { const salt = crypto.randomBytes(16); return `${salt.toString("hex")}:${crypto.scryptSync(password, salt, 64).toString("hex")}`; };
const newToken = () => crypto.randomBytes(32).toString("hex");
const sha = v => crypto.createHash("sha256").update(String(v)).digest("hex");
function passwordProblem(p) {
  return typeof p !== "string" || p.length < 8 || p.length > 100 || !/[A-Za-z]/.test(p) || !/\d/.test(p)
    ? "Password needs at least 8 characters, with letters and numbers" : "";
}

/* First-run super admin. Only a one-way hash of the temporary password is kept in the code. */
const FIRST_SUPER_HASH = "6351894cf6672a39093498990c42eb8c:b5bdc7e3af5f9fce38dcfd640bd299785ba57bddf1f6ff27bbec8a57119978892d65792f0ae7003b348a806cb806d365269ae76af4333d81235223b154b25fa2";

function open() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(path.join(DATA_DIR, "pf.db"));
  db.exec(`
    PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS companies(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, logo TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT);
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT, role TEXT NOT NULL CHECK(role IN ('super','admin','view')), company_id INTEGER REFERENCES companies(id), password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 1, created_at TEXT);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS kv(company_id INTEGER NOT NULL REFERENCES companies(id), k TEXT NOT NULL, v TEXT NOT NULL, ver INTEGER NOT NULL, PRIMARY KEY(company_id,k));
    CREATE TABLE IF NOT EXISTS filed(company_id INTEGER NOT NULL REFERENCES companies(id), month TEXT, type TEXT, ecr TEXT, members TEXT, filed_at TEXT, filed_by TEXT, PRIMARY KEY(company_id,month,type));
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user_id INTEGER, username TEXT, role TEXT, company_id INTEGER, company_name TEXT, action TEXT, detail TEXT, ip TEXT);
    CREATE INDEX IF NOT EXISTS audit_company ON audit(company_id,id);
  `);
  if (!db.prepare("SELECT 1 FROM users WHERE role='super'").get()) {
    const username = process.env.SUPERADMIN_USER || "superadmin", own = process.env.SUPERADMIN_PASSWORD;
    if (own && passwordProblem(own)) throw new Error("SUPERADMIN_PASSWORD: " + passwordProblem(own));
    db.prepare("INSERT INTO users(username,name,role,password,created_at) VALUES(?,'Super Admin','super',?,?)")
      .run(username, own ? hashSync(own) : FIRST_SUPER_HASH, new Date().toISOString());
    console.log(`Super admin "${username}" created. The password must be changed at first sign-in.`);
  }
  return db;
}
module.exports = { open, hashPassword, verifyPassword, hashSync, newToken, sha, passwordProblem };
