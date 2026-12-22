// Writes a full copy of the database to backups/. Restore with pg_restore (see README).
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function findPgDump() {
  if (process.env.PG_DUMP) return process.env.PG_DUMP;
  const base = "C:/Program Files/PostgreSQL";
  if (process.platform === "win32" && existsSync(base)) {
    const versions = readdirSync(base).sort((a, b) => Number(b) - Number(a));
    const found = versions.map(version => `${base}/${version}/bin/pg_dump.exe`).find(existsSync);
    if (found) return found;
  }
  return "pg_dump";
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL must be set.");
const url = new URL(process.env.DATABASE_URL);
const env = { ...process.env };
// The password goes through the environment so it is not visible in the process list.
if (url.password) env.PGPASSWORD = decodeURIComponent(url.password);
url.password = "";
if (process.env.PGSSL === "true") {
  env.PGSSLMODE = "verify-full";
  env.PGSSLROOTCERT = process.env.PGSSL_CA ? path.resolve(process.env.PGSSL_CA) : "system";
}

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../backups");
mkdirSync(directory, { recursive: true });
const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Manila" }).replace(" ", "_").replaceAll(":", "");
const file = path.join(directory, `comdx-${stamp}.dump`);
const schema = process.env.PG_SCHEMA?.trim();

try {
  execFileSync(findPgDump(), [
    "--format=custom", "--no-owner", "--no-privileges", `--file=${file}`,
    // Login sessions and reset links are temporary and should not be copied.
    "--exclude-table-data=*.user_sessions", "--exclude-table-data=*.password_reset_tokens",
    ...(schema ? [`--schema=${schema}`] : []),
    `--dbname=${url.href}`
  ], { env, stdio: "inherit" });
} catch (error) {
  console.error("Backup failed. Check that pg_dump is installed and is not older than the database server.");
  process.exit(1);
}
console.log(`Backup saved: ${file} (${Math.ceil(statSync(file).size / 1024)} KB)`);
