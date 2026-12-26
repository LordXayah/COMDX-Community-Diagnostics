import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import bcrypt from "bcryptjs";
import connectPgSimple from "connect-pg-simple";
import express from "express";
import session from "express-session";
import pg from "pg";
import { passwordResetRoutes } from "./password-reset.js";
import { requireCurrentSession } from "../middleware/session-version.js";

test("login, profile changes, bootstrap, and reset preserve session security", {
  skip: !process.env.TEST_DATABASE_URL
}, async t => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol) &&
    ["127.0.0.1", "[::1]"].includes(url.hostname) && url.pathname === "/comdx_reset_test" && !url.search && !url.hash,
    "Integration tests require a numeric loopback URL for comdx_reset_test without connection options.");
  const schema = `reset_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Pool({ connectionString: url.href });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  process.env.DATABASE_URL = url.href;
  process.env.PG_SCHEMA = schema;
  const { pool } = await import("../db/pool.js");
  let server;
  t.after(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await pool.end();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });
  const { default: authRoutes } = await import("./auth.js");
  const { default: apiRoutes } = await import("./api.js");
  const migrations = new URL("../../database/migrations/", import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    await pool.query(await readFile(new URL(file, migrations), "utf8"));
  }
  await pool.query(`
    INSERT INTO users (id, email, username, password_hash, name, role, referral_code)
    VALUES ($1, 'patient@example.test', 'patient', $2, 'Patient', 'user', 'PATIENT')
  `, [randomUUID(), await bcrypt.hash("old-password", 12)]);

  const sent = [];
  const app = express();
  app.use(express.json());
  const PgSessionStore = connectPgSimple(session);
  app.use(session({
    name: "comdx.sid",
    store: new PgSessionStore({ pool, tableName: "user_sessions", createTableIfMissing: true, pruneSessionInterval: false }),
    secret: "test-only-session-secret-long-enough", resave: false, saveUninitialized: false, rolling: true
  }));
  app.use("/api/auth", passwordResetRoutes({
    pool, secret: "test-only-session-secret-long-enough", email: async ({ text }) => { sent.push(/\b\d{6}\b/.exec(text)[0]); }
  }));
  app.use("/api/auth", authRoutes);
  app.use("/api", requireCurrentSession(pool));
  app.use("/api", apiRoutes);
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  // Reset email is sent after the response, so wait for it.
  const linkNumber = async count => {
    for (let i = 0; sent.length < count && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(sent.length, count);
    return sent[count - 1];
  };
  let cookie;
  const request = async (path, method = "GET", body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
    // The session is saved before the reply ends, so wait for all of it, as the browser does.
    await response.clone().arrayBuffer();
    return response;
  };
  assert.equal((await request("/auth/login", "POST", { email: "patient@example.test", password: "old-password", branchId: "baguio" })).status, 200);
  assert.equal((await request("/auth/forgot-password", "POST", { email: "patient@example.test" })).status, 202);
  const previousLink = await linkNumber(1);
  const profile = { name: "Patient", username: "patient", email: "new@example.test", age: null };
  assert.equal((await request("/state/me", "PUT", { user: profile })).status, 403);
  profile.currentPassword = "old-password";
  assert.equal((await request("/state/me", "PUT", { user: profile })).status, 200);
  profile.email = "patient@example.test";
  assert.equal((await request("/state/me", "PUT", { user: profile })).status, 200);
  assert.equal((await request("/auth/reset-password", "POST", { email: "patient@example.test", code: previousLink, password: "new-password" })).status, 400);
  assert.equal((await request("/bootstrap")).status, 200);
  assert.equal((await request("/me")).status, 200);
  assert.equal((await request("/auth/forgot-password", "POST", { email: profile.email })).status, 202);
  assert.equal((await request("/auth/reset-password", "POST", { email: profile.email, code: await linkNumber(2), password: "new-password" })).status, 200);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM user_sessions")).rows[0].count, 0);
  assert.equal((await request("/me")).status, 401);
  assert.equal((await request("/auth/login", "POST", { email: profile.email, password: "old-password", branchId: "baguio" })).status, 401);
  assert.equal((await request("/auth/login", "POST", { email: profile.email, password: "new-password", branchId: "baguio" })).status, 200);
  assert.equal((await request("/me")).status, 200);

  // Changing the password from the profile needs the current one, and keeps only this session
  const change = (currentPassword, newPassword) => request("/account/password", "POST", { currentPassword, newPassword });
  assert.equal((await request("/state/me", "PUT", { user: { ...profile, name: "New Name", currentPassword: "" } })).status, 403);
  const otherDevice = cookie;
  cookie = undefined;
  assert.equal((await request("/auth/login", "POST", { email: profile.email, password: "new-password" })).status, 200);
  assert.equal((await change("wrong-password", "third-password")).status, 403);
  assert.equal((await change("new-password", "short")).status, 400);
  assert.equal((await change("new-password", "new-password")).status, 400);
  assert.equal((await change("new-password", "third-password")).status, 200);
  assert.equal((await request("/me")).status, 200);
  const thisDevice = cookie;
  cookie = otherDevice;
  assert.equal((await request("/me")).status, 401);
  cookie = thisDevice;
  assert.equal((await request("/auth/login", "POST", { email: profile.email, password: "new-password" })).status, 401);
  assert.equal((await request("/auth/login", "POST", { email: profile.email, password: "third-password" })).status, 200);
});
