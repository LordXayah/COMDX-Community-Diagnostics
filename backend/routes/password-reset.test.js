import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import bcrypt from "bcryptjs";
import express from "express";
import nodemailer from "nodemailer";
import pg from "pg";
import { passwordResetRoutes } from "./password-reset.js";
import { requireCurrentSession } from "../middleware/session-version.js";
import { createResetMailer } from "../services/reset-mailer.js";

test("reset mail configuration requires TLS and a trusted application origin", async t => {
  const deliveries = [];
  const transport = t.mock.method(nodemailer, "createTransport", options => ({
    async sendMail(message) { deliveries.push({ options, message }); }
  }));
  const config = {
    APP_BASE_URL: "https://clinic.example.test", SMTP_HOST: "smtp.example.test", SMTP_PORT: "465",
    SMTP_USER: "test", SMTP_PASSWORD: "test", SMTP_FROM: "clinic@example.test", NODE_ENV: "production"
  };
  const mailer = createResetMailer(config);
  assert.ok(mailer);
  await mailer.sendReset("patient@example.test", "abc123");
  assert.equal(deliveries[0].options.secure, true);
  assert.equal(deliveries[0].options.requireTLS, true);
  assert.match(deliveries[0].message.text, /https:\/\/clinic\.example\.test\/reset-password\.html#token=abc123/);
  const startTls = createResetMailer({ ...config, SMTP_PORT: "587" });
  await startTls.sendReset("patient@example.test", "abc123");
  assert.equal(deliveries[1].options.secure, false);
  assert.equal(deliveries[1].options.requireTLS, true);
  assert.equal(createResetMailer({ ...config, APP_BASE_URL: "http://clinic.example.test" }), null);
  assert.equal(createResetMailer({ ...config, APP_BASE_URL: "https://user:pass@clinic.example.test" }), null);
  assert.equal(createResetMailer({ ...config, SMTP_PORT: "25" }), null);
  assert.equal(createResetMailer({ ...config, SMTP_PASSWORD: "" }), null);
  assert.ok(createResetMailer({ ...config, APP_BASE_URL: "http://localhost:3000", NODE_ENV: "development" }));
  transport.mock.restore();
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
  app.use(passwordResetRoutes({ pool: null, mailer: null, secret: "test-only" }));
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

test("reset tokens are private, expiring, single-use, and revoke sessions", {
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
  await pool.query(await readFile(new URL("../../database/migrations/001_initial_schema.sql", import.meta.url), "utf8"));
  await pool.query(await readFile(new URL("../../database/migrations/003_password_reset.sql", import.meta.url), "utf8"));
  const userId = randomUUID();
  const otherId = randomUUID();
  await pool.query(`
    INSERT INTO users (id, email, username, password_hash, name, role, referral_code)
    VALUES ($1, 'patient@example.test', 'patient', $2, 'Patient', 'user', 'PATIENT'),
           ($3, 'other@example.test', 'other', $2, 'Other', 'staff', 'OTHER')
  `, [userId, await bcrypt.hash("old-password", 12), otherId]);
  await pool.query(`
    INSERT INTO user_sessions (sid, sess, expire)
    VALUES ('patient-session', $1::json, now() + interval '1 hour'),
           ('other-session', $2::json, now() + interval '1 hour')
  `, [JSON.stringify({ user: { id: userId } }), JSON.stringify({ user: { id: otherId } })]);
  const sent = [];
  let failDelivery = false;
  const mailer = { async sendReset(email, token) {
    if (failDelivery) throw new Error("SMTP failure");
    sent.push({ email, token });
  } };
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use("/api/auth", passwordResetRoutes({ pool, mailer, secret: "test-only-session-secret-long-enough" }));
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  // Reset email is sent after the response, so wait for it.
  const waitFor = async condition => {
    for (let i = 0; !condition() && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.ok(condition());
  };
  const requestLink = async (email, ip) => {
    const count = sent.length;
    const response = await post("/forgot-password", { email }, ip);
    if (response.status === 202) await waitFor(() => sent.length > count);
    return response;
  };
  const post = async (path, body, ip = "192.0.2.1") => {
    const response = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": ip },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };

  const known = await requestLink("patient@example.test");
  const unknown = await post("/forgot-password", { email: "unknown@example.test" });
  assert.deepEqual(known, unknown);
  assert.equal(known.status, 202);
  const firstToken = sent[0].token;
  const stored = await pool.query("SELECT token_hash, user_id FROM password_reset_tokens WHERE token_hash = $1", [
    createHash("sha256").update(firstToken).digest("hex")
  ]);
  assert.equal(stored.rows[0].user_id, userId);
  assert.notEqual(stored.rows[0].token_hash, firstToken);
  // An address without an account gets the same answer but no email.
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(sent.length, 1);
  assert.equal((await post("/reset-password", { token: firstToken, password: "short" })).status, 400);
  assert.equal((await post("/reset-password", { token: firstToken, password: "é".repeat(40) })).status, 400);

  await requestLink("patient@example.test");
  const secondToken = sent.at(-1).token;
  const attempts = await Promise.all([
    post("/reset-password", { token: secondToken, password: "new-password" }),
    post("/reset-password", { token: secondToken, password: "new-password" })
  ]);
  assert.deepEqual(attempts.map(result => result.status).sort(), [200, 400]);
  assert.equal((await post("/reset-password", { token: firstToken, password: "another-password" })).status, 400);
  const updated = (await pool.query("SELECT password_hash, auth_version FROM users WHERE id = $1", [userId])).rows[0];
  assert.equal(updated.auth_version, 1);
  assert.equal(await bcrypt.compare("new-password", updated.password_hash), true);
  assert.deepEqual((await pool.query("SELECT sid FROM user_sessions ORDER BY sid")).rows.map(row => row.sid), ["other-session"]);

  await requestLink("patient@example.test");
  const expiredToken = sent.at(-1).token;
  await pool.query("UPDATE password_reset_tokens SET expires_at = now() - interval '1 minute' WHERE token_hash = $1",
    [createHash("sha256").update(expiredToken).digest("hex")]);
  assert.equal((await post("/reset-password", { token: expiredToken, password: "new-password" })).status, 400);
  const before = (await pool.query("SELECT count(*)::int AS count FROM password_reset_tokens")).rows[0].count;
  failDelivery = true;
  const errorLog = t.mock.method(console, "error", () => {});
  assert.equal((await post("/forgot-password", { email: "other@example.test" })).status, 202);
  await waitFor(() => errorLog.mock.callCount() === 1);
  errorLog.mock.restore();
  const after = (await pool.query("SELECT count(*)::int AS count FROM password_reset_tokens")).rows[0].count;
  assert.ok(after <= before);
  failDelivery = false;
  for (let i = 0; i < 5; i++) {
    assert.equal((await post("/forgot-password", { email: "limited@example.test" }, `192.0.2.${i + 2}`)).status, 202);
  }
  assert.equal((await post("/forgot-password", { email: "limited@example.test" }, "192.0.2.9")).status, 429);
  for (let i = 0; i < 10; i++) {
    assert.equal((await post("/forgot-password", { email: `ip-limit-${i}@example.test` }, "192.0.2.30")).status, 202);
  }
  assert.equal((await post("/forgot-password", { email: "ip-limit-last@example.test" }, "192.0.2.30")).status, 429);
  for (let i = 0; i < 20; i++) {
    assert.equal((await post("/reset-password", { token: "a".repeat(64), password: "new-password" }, "192.0.2.31")).status, 400);
  }
  assert.equal((await post("/reset-password", { token: "a".repeat(64), password: "new-password" }, "192.0.2.31")).status, 429);

  await requestLink("other@example.test", "192.0.2.20");
  const oldEmailToken = sent.at(-1).token;
  await pool.query("UPDATE users SET email = 'changed@example.test' WHERE id = $1", [otherId]);
  assert.equal((await post("/reset-password", { token: oldEmailToken, password: "new-password" }, "192.0.2.20")).status, 400);

  for (const role of ["staff", "admin"]) {
    const id = randomUUID();
    const email = `${role}@example.test`;
    await pool.query("INSERT INTO users (id, email, username, password_hash, name, role, referral_code) VALUES ($1, $2, $3, $4, $5, $3, $6)",
      [id, email, role, "unused", role, role.toUpperCase()]);
    assert.equal((await requestLink(email, "192.0.2.21")).status, 202);
    assert.equal((await post("/reset-password", { token: sent.at(-1).token, password: "new-password" }, "192.0.2.21")).status, 200);
  }
});
