"use strict";
/* Forgotten super admin password:  node reset-superadmin.js  (run on the server) */
const crypto = require("node:crypto");
const { open, hashSync } = require("./lib/db");
const db = open();
const user = db.prepare("SELECT * FROM users WHERE role='super'").get();
const password = "Pf1-" + crypto.randomBytes(9).toString("base64url");
db.prepare("UPDATE users SET password=?, must_change=1, active=1 WHERE id=?").run(hashSync(password), user.id);
db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);
console.log(`Username: ${user.username}\nTemporary password: ${password}`);
