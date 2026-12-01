// Safe idempotent test-account provisioning for the DEV database
// (bahar-original-db) — remote D1 only, via `wrangler d1 execute`.
//
// - Reads the current state first; inserts ONLY the 7 test users that are
//   missing (INSERT OR IGNORE). Existing rows are never updated or deleted.
// - Each new account gets an independent random 12-char password, hashed
//   with the exact algorithm from src/lib/auth.ts (scrypt, salt:hash).
// - mustChangePassword = true, so the password must be changed at first login.
// - Passwords are NEVER printed to the log. They are written to
//   provisioned-test-accounts.json (newly created accounts only) for the
//   workflow to upload as a short-lived artifact.
// - Never touches scripts/seed.ts, the production Worker, or bahar-db.

import { execFileSync } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { writeFileSync } from "node:fs";

const DB = "bahar-original-db";
const OUT = "provisioned-test-accounts.json";

// National IDs + names match scripts/seed.ts and scripts/set-test-accounts.ts.
// school: true = link to the dev DB's primary school when one exists
// (SUPER_ADMIN and ADMIN stay school-less, as on production).
const ACCOUNTS = [
  { nationalId: "1000000011", role: "SUPER_ADMIN", firstName: "سارا", lastName: "محمدی", school: false },
  { nationalId: "1000000028", role: "ADMIN", firstName: "رضا", lastName: "کریمی", school: false },
  { nationalId: "2000000010", role: "MANAGER", firstName: "مریم", lastName: "احمدی", school: true },
  { nationalId: "2000000029", role: "DEPUTY", firstName: "علی", lastName: "رضایی", school: true },
  { nationalId: "3000000011", role: "TEACHER", firstName: "نرگس", lastName: "حسینی", school: true },
  { nationalId: "6000000014", role: "PARENT", firstName: "محمود", lastName: "رضایی", school: true },
  { nationalId: "5000000013", role: "STUDENT", firstName: "امیرحسین", lastName: "رضایی", school: true },
];

const PASSWORD_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#$%&";
const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

function randomFrom(alphabet, n) {
  const bytes = randomBytes(n);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

// Same as hashPassword() in src/lib/auth.ts
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function sqlStr(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function runSql(sql) {
  const out = execFileSync(
    "wrangler",
    ["d1", "execute", DB, "--remote", "--command", sql, "--json"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const parsed = JSON.parse(out);
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || first.success === false) {
    throw new Error(`D1 query failed: ${out.slice(0, 500)}`);
  }
  return first.results ?? first.result ?? [];
}

function main() {
  const ids = ACCOUNTS.map((a) => a.nationalId).join("','");
  const existing = runSql(
    `SELECT nationalId, role FROM "User" WHERE nationalId IN ('${ids}')`,
  );
  const existingIds = new Set(existing.map((r) => r.nationalId));
  const missing = ACCOUNTS.filter((a) => !existingIds.has(a.nationalId));

  // Primary school (if the dev DB has one) for school-linked roles.
  let schoolId = null;
  try {
    const schools = runSql(`SELECT id FROM "School" ORDER BY createdAt ASC LIMIT 1`);
    if (schools.length > 0) schoolId = schools[0].id;
  } catch {
    schoolId = null; // no School table/rows: leave schoolId NULL
  }

  const now = new Date().toISOString();
  const created = [];
  if (missing.length > 0) {
    const values = missing.map((a) => {
      const password = randomFrom(PASSWORD_ALPHABET, 12);
      const row = {
        id: "c" + randomFrom(ID_ALPHABET, 24),
        nationalId: a.nationalId,
        passwordHash: hashPassword(password),
        tempPassword: password,
        role: a.role,
        firstName: a.firstName,
        lastName: a.lastName,
        schoolId: a.school ? schoolId : null,
        password,
      };
      created.push(row);
      return `(${sqlStr(row.id)}, ${sqlStr(row.nationalId)}, ${sqlStr(row.passwordHash)}, ${sqlStr(row.tempPassword)}, 1, ${sqlStr(row.role)}, '[]', ${sqlStr(row.firstName)}, ${sqlStr(row.lastName)}, ${sqlStr(row.schoolId)}, 1, 0, NULL, 0, ${sqlStr(now)}, ${sqlStr(now)})`;
    });
    runSql(
      `INSERT OR IGNORE INTO "User" (id, nationalId, passwordHash, tempPassword, mustChangePassword, role, permissions, firstName, lastName, schoolId, isActive, failedAttempts, lockedUntil, tokenVersion, createdAt, updatedAt) VALUES ${values.join(", ")}`,
    );
    // Persist passwords immediately, before verification, so a later
    // failure can never orphan accounts with unknown passwords.
    writeFileSync(
      OUT,
      JSON.stringify(
        created.map((c) => ({
          nationalId: c.nationalId,
          role: c.role,
          firstName: c.firstName,
          lastName: c.lastName,
          password: c.password,
        })),
        null,
        2,
      ),
    );
  } else {
    writeFileSync(OUT, JSON.stringify([], null, 2));
  }

  const total = runSql(`SELECT count(*) AS userCount FROM "User"`);
  const rows = runSql(
    `SELECT nationalId, role, firstName, lastName, mustChangePassword, isActive, schoolId FROM "User" WHERE nationalId IN ('${ids}') ORDER BY nationalId`,
  );
  // The artifact always comes from the DB itself (tempPassword holds the
  // initial password until first login clears it), so a re-run can recover
  // the passwords of accounts created by an earlier run, too.
  const recoverable = runSql(
    `SELECT nationalId, role, firstName, lastName, tempPassword AS password FROM "User" WHERE nationalId IN ('${ids}') AND tempPassword IS NOT NULL ORDER BY nationalId`,
  );
  writeFileSync(OUT, JSON.stringify(recoverable, null, 2));
  console.log(
    JSON.stringify(
      {
        userCount: total[0]?.userCount ?? null,
        preExisting: [...existingIds],
        created: created.map((c) => c.nationalId),
        accounts: rows,
      },
      null,
      2,
    ),
  );
}

main();
