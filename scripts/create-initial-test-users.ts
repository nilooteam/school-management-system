import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const roleDefs = [
  ["SUPER_ADMIN", "سارا", "محمدی", "100000001"],
  ["ADMIN", "رضا", "کریمی", "100000002"],
  ["MANAGER", "مریم", "احمدی", "200000001"],
  ["DEPUTY", "علی", "رضایی", "200000002"],
  ["TEACHER", "نرگس", "حسینی", "300000001"],
  ["STUDENT", "آرمان", "رضایی", "500000001"],
  ["PARENT", "مهدی", "رضایی", "600000001"],
] as const;

function nationalId(base: string) {
  const d = base.padStart(9, "0").split("").map(Number);
  const rem = d.reduce((s, n, i) => s + n * (10 - i), 0) % 11;
  return base.padStart(9, "0") + String(rem < 2 ? rem : 11 - rem);
}
function password() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%&*";
  const bytes = crypto.randomBytes(16);
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
}
function hashPassword(value: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(value, salt, 64).toString("hex");
}

async function main() {
  // Idempotent: never delete or overwrite existing users.
  const created: Array<{ role: string; username: string; password: string }> = [];
  for (const [role, firstName, lastName, base] of roleDefs) {
    const username = nationalId(base);
    const existing = await db.user.findUnique({ where: { nationalId: username } });
    if (existing) {
      console.log("SKIP existing account:", role, username);
      continue;
    }
    const plainPassword = password();
    await db.user.create({
      data: {
        nationalId: username,
        passwordHash: hashPassword(plainPassword),
        tempPassword: plainPassword,
        mustChangePassword: true,
        role,
        permissions: "[]",
        firstName,
        lastName,
        isActive: true,
      },
    });
    created.push({ role, username, password: plainPassword });
  }
  console.log("NEW_TEST_ACCOUNTS=" + JSON.stringify(created));
}
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => db.$disconnect());
