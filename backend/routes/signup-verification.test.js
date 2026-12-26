import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import express from "express";
import pg from "pg";
import { signupVerification } from "./signup-verification.js";

async function listen(t, options) {
  const app = express();
  app.use(express.json());
  app.use(signupVerification(options));
  // Stands in for the real account creation: "reject" plays a form error further down the line.
  app.post("/register", (req, res) => res.sendStatus(req.body.reject ? 400 : 201));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  return (path, body) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
}

test("sign-up needs no code when email is not configured", async t => {
  const request = await listen(t, { pool: null, email: null, secret: "test-only" });
  assert.deepEqual(await (await request("/signup-code", { email: "a@example.test" })).json(), { required: false });
  assert.equal((await request("/register", { email: "a@example.test" })).status, 201);
});

test("an account is only created with the code emailed to that address", {
  skip: !process.env.TEST_DATABASE_URL
}, async t => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol) &&
    ["127.0.0.1", "[::1]"].includes(url.hostname) && url.pathname === "/comdx_reset_test" && !url.search && !url.hash,
    "Integration tests require a numeric loopback URL for comdx_reset_test without connection options.");
  const schema = `signup_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString: url.href });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString: url.href, options: `-c search_path=${schema}` });
  t.after(async () => {
    await pool.end();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });
  const migrations = new URL("../../database/migrations/", import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    await pool.query(await readFile(new URL(file, migrations), "utf8"));
  }
  await pool.query(`
    INSERT INTO users (id, email, username, password_hash, name, phone, role, referral_code)
    VALUES ($1, 'taken@example.test', 'taken', 'x', 'Taken', '09171234567', 'user', 'TAKEN')
  `, [randomUUID()]);
  const sent = [];
  let failDelivery = false;
  const request = await listen(t, {
    pool, secret: "test-only-session-secret-long-enough",
    email: async message => {
      if (failDelivery) throw new Error("Delivery failure");
      sent.push(message);
    }
  });
  const askCode = async email => {
    assert.equal((await request("/signup-code", { email })).status, 202);
    return /\b\d{6}\b/.exec(sent.at(-1).text)?.[0];
  };
  const register = async (email, emailCode, extra) => (await request("/register", { email, emailCode, ...extra })).status;
  const other = code => String((Number(code) + 1) % 1000000).padStart(6, "0");

  assert.equal(await register("new@example.test"), 400, "no code");
  const code = await askCode("New@Example.test");
  assert.equal(sent.at(-1).to, "new@example.test");
  assert.equal(await register("new@example.test", other(code)), 400, "wrong code");
  assert.equal(await register("someone@example.test", code), 400, "code belongs to one address");
  for (let i = 0; i < 6; i++) assert.equal(await register("new@example.test", code, { reject: true }), 400);
  assert.equal(await register("new@example.test", code), 201, "correct code survives form errors");
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(await register("new@example.test", code), 400, "single use");

  const limited = await askCode("guess@example.test");
  for (let i = 0; i < 5; i++) await register("guess@example.test", other(limited));
  assert.equal(await register("guess@example.test", limited), 400, "locked after 5 wrong guesses");

  const expired = await askCode("late@example.test");
  await pool.query("UPDATE signup_email_codes SET expires_at = now() - interval '1 second' WHERE email = 'late@example.test'");
  assert.equal(await register("late@example.test", expired), 400, "expired");

  assert.equal(await askCode("taken@example.test"), undefined, "no code for a registered address");
  assert.match(sent.at(-1).subject, /already have/);

  failDelivery = true;
  assert.equal((await request("/signup-code", { email: "down@example.test" })).status, 502);
});
