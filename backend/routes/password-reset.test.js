import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import nodemailer from "nodemailer";
import pg from "pg";
import { passwordResetRoutes } from "./password-reset.js";
import { requireCurrentSession } from "../middleware/session-version.js";
import { createEmailSender, createSmsSender, mobileNumber } from "../services/notifier.js";

test("email and text senders need complete settings", async t => {
  const deliveries = [];
  const transport = t.mock.method(nodemailer, "createTransport", options => ({
    async sendMail(message) { deliveries.push({ options, message }); }
  }));
  const config = { SMTP_HOST: "smtp.example.test", SMTP_PORT: "465", SMTP_USER: "test", SMTP_PASSWORD: "test", SMTP_FROM: "clinic@example.test" };
  const message = { to: "patient@example.test", subject: "Code", text: "123456" };
  await createEmailSender(config)(message);
  assert.equal(deliveries[0].options.secure, true);
  assert.equal(deliveries[0].options.requireTLS, true);
  assert.equal(createEmailSender({ ...config, SMTP_PORT: "25" }), null);
  assert.equal(createEmailSender({ ...config, SMTP_PASSWORD: "" }), null);
  assert.equal(createEmailSender({ BREVO_API_KEY: "key" }), null);
  assert.equal(createSmsSender({}), null);
  transport.mock.restore();

  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify([{ message_id: 1 }]), { status: 200 });
  });
  await createEmailSender({ BREVO_API_KEY: "key", SMTP_FROM: "COMDX Clinic <clinic@example.test>" })(message);
  assert.deepEqual(JSON.parse(calls[0].options.body).sender, { email: "clinic@example.test", name: "COMDX Clinic" });
  await createSmsSender({ SEMAPHORE_API_KEY: "key" })({ to: "639171234567", text: "123456" });
  assert.equal(calls[1].options.body.get("number"), "639171234567");
  assert.equal(mobileNumber("0917 123 4567"), "639171234567");
  assert.equal(mobileNumber("+639171234567"), "639171234567");
  assert.equal(mobileNumber("12345678"), null);
});

test("stale and legacy sessions cannot access protected routes", async t => {
  const app = express();
  app.use((req, _res, next) => {
    const version = req.get("x-version");
    req.session = {
      user: version ? { id: "user", authVersion: version === "legacy" ? undefined : Number(version) } : null,
      destroy(callback) { callback(); }
    };
    next();
  });
  app.use(requireCurrentSession({ query: async () => ({ rows: [{ auth_version: 2 }] }) }));
  app.get("/", (_req, res) => res.sendStatus(204));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  assert.equal((await fetch(url, { headers: { "x-version": "2" } })).status, 204);
  assert.equal((await fetch(url, { headers: { "x-version": "1" } })).status, 401);
  assert.equal((await fetch(url, { headers: { "x-version": "legacy" } })).status, 401);
});

test("reset reports missing email configuration without claiming success", async t => {
  const app = express();
  app.use(express.json());
  app.use(passwordResetRoutes({ pool: null, email: null, sms: null, secret: "test-only" }));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ["/forgot-password", "/reset-password"]) {
    const response = await fetch(`${base}${path}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /not configured/);
  }
});

test("reset codes are private, expiring, single-use, limited, and revoke sessions", {
  skip: !process.env.TEST_DATABASE_URL
}, async t => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol) &&
    ["127.0.0.1", "[::1]"].includes(url.hostname) && url.pathname === "/comdx_reset_test" && !url.search && !url.hash,
    "Integration tests require a numeric loopback URL for comdx_reset_test without connection options.");
  const schema = `reset_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString: url.href });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString: url.href, options: `-c search_path=${schema}` });
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });
  const migrations = new URL("../../database/migrations/", import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    await pool.query(await readFile(new URL(file, migrations), "utf8"));
  }
  const userId = randomUUID();
  const otherId = randomUUID();
  await pool.query(`
    INSERT INTO users (id, email, username, password_hash, name, phone, role, referral_code)
    VALUES ($1, 'patient@example.test', 'patient', $2, 'Patient', '09171234567', 'user', 'PATIENT'),
           ($3, 'other@example.test', 'other', $2, 'Other', 'none', 'staff', 'OTHER')
  `, [userId, await bcrypt.hash("old-password", 12), otherId]);
  await pool.query(`
    INSERT INTO user_sessions (sid, sess, expire)
    VALUES ('patient-session', $1::json, now() + interval '1 hour'),
           ('other-session', $2::json, now() + interval '1 hour')
  `, [JSON.stringify({ user: { id: userId } }), JSON.stringify({ user: { id: otherId } })]);
  const sent = [];
  let failDelivery = false;
  const deliver = channel => async ({ to, text }) => {
    if (failDelivery) throw new Error("Delivery failure");
    sent.push({ channel, to, code: /\b\d{6}\b/.exec(text)[0] });
  };
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use("/api/auth", passwordResetRoutes({ pool, email: deliver("email"), sms: deliver("sms"), secret: "test-only-session-secret-long-enough" }));
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  const post = async (path, body, ip = "192.0.2.1") => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };
  // Codes are sent after the response, so wait for them.
  const waitFor = async condition => {
    for (let i = 0; !condition() && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(condition());
  };
  const requestCode = async (email, ip, method = "email") => {
    const count = sent.length;
    assert.equal((await post("/forgot-password", { email, method }, ip)).status, 202);
    await waitFor(() => sent.length > count);
    return sent.at(-1).code;
  };
  const reset = (email, code, password = "new-password", ip = "192.0.2.1") => post("/reset-password", { email, code, password }, ip);
  const wrong = code => code === "000000" ? "111111" : "000000";

  const first = await requestCode("patient@example.test");
  assert.equal(sent[0].channel, "email");
  const stored = await pool.query("SELECT token_hash FROM password_reset_tokens WHERE user_id = $1", [userId]);
  assert.ok(!stored.rows[0].token_hash.includes(first) && stored.rows[0].token_hash.length === 64);
  // An address without an account gets the same answer but no message.
  assert.equal((await post("/forgot-password", { email: "unknown@example.test" })).status, 202);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(sent.length, 1);
  assert.equal((await reset("patient@example.test", first, "short")).status, 400);

  const second = await requestCode("patient@example.test", "192.0.2.1", "sms");
  assert.deepEqual([sent.at(-1).channel, sent.at(-1).to], ["sms", "639171234567"]);
  if (second !== first) assert.equal((await reset("patient@example.test", first)).status, 400, "only the newest code works");
  const attempts = await Promise.all([reset("patient@example.test", second), reset("patient@example.test", second)]);
  assert.deepEqual(attempts.map(result => result.status).sort(), [200, 400]);
  const updated = (await pool.query("SELECT password_hash, auth_version FROM users WHERE id = $1", [userId])).rows[0];
  assert.equal(updated.auth_version, 1);
  assert.equal(await bcrypt.compare("new-password", updated.password_hash), true);
  assert.deepEqual((await pool.query("SELECT sid FROM user_sessions ORDER BY sid")).rows.map(row => row.sid), ["other-session"]);

  // Five wrong guesses end the code, even if the sixth is right.
  const guessed = await requestCode("other@example.test", "192.0.2.21");
  for (let i = 0; i < 5; i++) assert.equal((await reset("other@example.test", wrong(guessed), "new-password", "192.0.2.21")).status, 400);
  assert.equal((await reset("other@example.test", guessed, "new-password", "192.0.2.21")).status, 400);

  const expired = await requestCode("other@example.test", "192.0.2.22");
  await pool.query("UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL");
  assert.equal((await reset("other@example.test", expired, "new-password", "192.0.2.22")).status, 400);

  failDelivery = true;
  const errorLog = t.mock.method(console, "error", () => {});
  assert.equal((await post("/forgot-password", { email: "other@example.test" }, "192.0.2.23")).status, 202);
  await waitFor(() => errorLog.mock.callCount() === 1);
  errorLog.mock.restore();
  failDelivery = false;
  for (let i = 0; i < 5; i++) {
    assert.equal((await post("/forgot-password", { email: "limited@example.test" }, `192.0.2.${i + 40}`)).status, 202);
  }
  assert.equal((await post("/forgot-password", { email: "limited@example.test" }, "192.0.2.49")).status, 429);
  for (let i = 0; i < 10; i++) assert.equal((await reset("guess@example.test", "123456", "new-password", `192.0.2.${i + 60}`)).status, 400);
  assert.equal((await reset("guess@example.test", "123456", "new-password", "192.0.2.99")).status, 429);
});
