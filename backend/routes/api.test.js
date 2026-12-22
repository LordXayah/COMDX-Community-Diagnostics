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

test("calendar events are visible to users and branch-locked for staff", async t => {
  const originalQuery = pool.query;
  const events = [];
  pool.query = async (sql, params = []) => {
    if (sql.includes('admin_level AS "adminLevel"') && sql.includes("FROM users WHERE id")) {
      return { rows: [{ branchId: "baguio", adminLevel: null, role: "staff" }] };
    }
    if (sql.includes("FROM branches WHERE id = $1")) return { rows: [{ id: "baguio", name: "Baguio City" }] };
    if (sql.includes("INSERT INTO calendar_events")) {
      const event = {
        id: params[0], branchId: params[1], title: params[2], date: params[3],
        startTime: params[4], endTime: params[5], audience: params[6],
        location: params[7], topic: params[8], registrationUrl: params[9]
      };
      events.push(event);
      return { rows: [event] };
    }
    if (sql.includes("FROM calendar_events e")) return { rows: events };
    if (sql.includes("DELETE FROM calendar_events")) {
      return { rowCount: events.findIndex(event => event.id === params[0] && (!params[1] || event.branchId === params[1])) >= 0 ? 1 : 0, rows: [{ id: params[0] }] };
    }
    return { rows: [], rowCount: 0 };
  };
  const originalConnect = pool.connect;
  pool.connect = async () => ({ query: (sql, params) => pool.query(sql, params), release() {} });
  t.after(() => { pool.query = originalQuery; pool.connect = originalConnect; });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.get("x-test-role");
    req.session = { user: role ? { id: "00000000-0000-4000-8000-000000000099", role } : null };
    next();
  });
  app.use(apiRoutes);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const request = (path, role, options = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(role ? { "x-test-role": role } : {}) }
  });
  assert.equal((await request("/calendar-events", null)).status, 401);
  assert.equal((await request("/calendar-events", "user", {
    method: "POST", body: JSON.stringify({ branchId: "baguio", title: "Event", date: "2027-01-10" })
  })).status, 403);
  assert.equal((await request("/calendar-events", "staff", {
    method: "POST", body: JSON.stringify({ branchId: "cavite", title: "Event", date: "2027-01-10" })
  })).status, 403);
  const created = await request("/calendar-events", "staff", {
    method: "POST", body: JSON.stringify({ branchId: "baguio", title: "Wellness Day", date: "2027-01-10" })
  });
  assert.equal(created.status, 201);
  const { event } = await created.json();
  assert.equal(event.branch, "Baguio City");
  assert.equal((await (await request("/calendar-events", "user")).json()).events.length, 1);
  assert.equal((await request(`/calendar-events/${event.id}`, "staff", { method: "DELETE" })).status, 204);
});

test("only an administrator can register another administrator", async t => {
  const originalConnect = pool.connect;
  let insertedRole;
  let insertedAdminLevel;
  let auditType;
  let creatorLevel = "main";
  const originalQuery = pool.query;
  pool.query = async sql => {
    if (sql.includes("admin_level AS")) return { rows: [{ adminLevel: creatorLevel, branchId: "baguio" }] };
    return { rows: [] };
  };
  pool.connect = async () => ({
    async query(sql, params = []) {
      if (sql.includes("INSERT INTO users")) {
        insertedRole = params[7];
        insertedAdminLevel = params[10];
        return {
          rows: [{
            id: params[0], email: params[1], username: params[2], name: params[4],
            role: insertedRole, branchId: params[8], referralCode: params[9]
          }]
        };
      }
      if (sql.includes("INSERT INTO audit_events")) auditType = params[2];
      return { rows: [], rowCount: 0 };
    },
    release() {}
  });
  t.after(() => {
    pool.connect = originalConnect;
    pool.query = originalQuery;
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.get("x-test-role");
    req.session = { user: role ? { id: "00000000-0000-4000-8000-000000000099", role } : null };
    next();
  });
  app.use(apiRoutes);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const request = role => fetch(`http://127.0.0.1:${server.address().port}/admin/users`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-test-role": role },
    body: JSON.stringify({
      name: "Portal Owner", email: "owner@example.test", username: "owner",
      password: "password123", role: "admin", adminLevel: "main", branchId: "baguio"
    })
  });
  assert.equal((await request("staff")).status, 403);
  const response = await request("admin");
  assert.equal(response.status, 201);
  assert.equal(insertedRole, "admin");
  assert.equal(insertedAdminLevel, "main");
  assert.equal(auditType, "admin.created");
  creatorLevel = "secondary";
  assert.equal((await request("admin")).status, 403);
});

test("a Main Admin can deactivate another Main Admin but not themselves or the final one", async t => {
  const actorId = "00000000-0000-4000-8000-000000000099";
  const targetId = "00000000-0000-4000-8000-000000000098";
  const originalQuery = pool.query;
  const originalConnect = pool.connect;
  let activeMainAdmins = [{ id: actorId }, { id: targetId }];
  let revoked = false;
  pool.query = async sql => {
    if (sql.includes("admin_level FROM users")) return { rows: [{ admin_level: "main" }] };
    return { rows: [] };
  };
  pool.connect = async () => ({
    async query(sql, params = []) {
      if (sql.includes("SELECT id FROM users") && sql.includes("admin_level = 'main'")) {
        return { rows: activeMainAdmins };
      }
      if (sql.includes("SELECT id, name, email, role")) {
        return params[0] === targetId
          ? { rowCount: 1, rows: [{ id: targetId, name: "Previous Main Admin", email: "old-main@example.test", role: "admin", adminLevel: "main", status: "Active" }] }
          : { rowCount: 0, rows: [] };
      }
      if (sql.includes("UPDATE users") && params[0] === targetId) revoked = true;
      return { rows: [], rowCount: 0 };
    },
    release() {}
  });
  t.after(() => {
    pool.query = originalQuery;
    pool.connect = originalConnect;
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { user: { id: actorId, role: "admin" } };
    next();
  });
  app.use(apiRoutes);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const request = id => fetch(`http://127.0.0.1:${server.address().port}/admin/users/${id}`, { method: "DELETE" });
  assert.equal((await request(actorId)).status, 409);
  assert.equal((await request(targetId)).status, 204);
  assert.equal(revoked, true);
  activeMainAdmins = [{ id: actorId }];
  assert.equal((await request(targetId)).status, 409);
});
