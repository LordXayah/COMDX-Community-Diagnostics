import assert from "node:assert/strict";
import test from "node:test";
import express from "express";

process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
const { pool } = await import("../db/pool.js");
const { default: apiRoutes } = await import("./api.js");

test("notification read status is saved and restored separately for every role", async t => {
  const states = new Map();
  const roles = { patient: "user", staff: "staff", admin: "admin" };
  const originalConnect = pool.connect;
  const originalQuery = pool.query;
  const query = async (sql, params = []) => {
    if (sql.includes("SELECT state FROM user_state")) {
      return { rows: states.has(params[0]) ? [{ state: states.get(params[0]) }] : [] };
    }
    if (sql.includes("INSERT INTO user_state")) states.set(params[0], JSON.parse(params[1]));
    if (sql.includes("FROM users WHERE id = $1")) {
      return { rows: [{ id: params[0], role: roles[params[0]], email: `${params[0]}@example.test`, name: params[0] }] };
    }
    return { rows: [] };
  };
  pool.query = query;
  pool.connect = async () => ({ query, release() {} });
  t.after(() => {
    pool.connect = originalConnect;
    pool.query = originalQuery;
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const id = req.get("x-test-user");
    req.session = { user: roles[id] ? { id, role: roles[id] } : null };
    next();
  });
  app.use(apiRoutes);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, user, options = {}) => fetch(`${base}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) }
  });

  assert.equal((await request("/notifications/read", null, { method: "POST", body: "{}" })).status, 401);
  for (const id of Object.keys(roles)) {
    assert.equal((await request("/notifications/read", id, {
      method: "POST", body: JSON.stringify({ ids: [`${id}-update`] })
    })).status, 204);
  }
  for (const id of Object.keys(roles)) {
    const response = await request("/bootstrap", id);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).readNotificationIds, [`${id}-update`]);
  }
});
