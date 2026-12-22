// Creates one of the two Main Admin accounts without adding any demo data.
// Set ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD and optionally ADMIN_BRANCH, then run: npm run admin:create
import "dotenv/config";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { pool } from "./pool.js";
import { withTransaction } from "../services/http.js";
import { assertMainAdminSlot } from "../services/main-admin.js";
import { branchIds, emailPattern, isAcceptablePassword, isPlainText, passwordRule } from "../services/validation.js";

const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const name = String(process.env.ADMIN_NAME || "").trim();
const password = String(process.env.ADMIN_PASSWORD || "");
const branchId = String(process.env.ADMIN_BRANCH || "baguio").trim();

try {
  if (!emailPattern.test(email) || name.length < 2 || !isPlainText(name) || !branchIds.has(branchId)) {
    throw new Error("Set ADMIN_EMAIL, ADMIN_NAME and a valid ADMIN_BRANCH.");
  }
  if (!isAcceptablePassword(password)) throw new Error(passwordRule);
  const passwordHash = await bcrypt.hash(password, 12);
  await withTransaction(pool, async client => {
    await assertMainAdminSlot(client);
    const id = randomUUID();
    await client.query(`
      INSERT INTO users (id, email, username, password_hash, name, role, admin_level, branch_id, referral_code, package_name)
      VALUES ($1, $2, $2, $3, $4, 'admin', 'main', $5, $6, 'Main Admin')
    `, [id, email, passwordHash, name, branchId, `COMDX-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`]);
    await client.query("INSERT INTO user_state (user_id, state) VALUES ($1, '{}'::jsonb)", [id]);
  });
  console.log(`Main Admin created for ${email}.`);
} catch (error) {
  console.error(error.code === "23505" ? "An account already uses that email." : error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
