import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { clinicRoutes } from "./clinic.js";

const patientId = "11111111-1111-4111-8111-111111111111";
const otherPatientId = "22222222-2222-4222-8222-222222222222";
const staffId = "33333333-3333-4333-8333-333333333333";

function fixture() {
  const calls = [];
  let state = { appointments: [{ id: "APT-1", doctor: "Consultation", date: "old", fee: "0" }] };
  const query = async (sql, params = []) => {
    calls.push({ sql, params });
    if (sql.includes("FROM users u LEFT JOIN branches b")) {
      return {
        rowCount: [patientId, otherPatientId].includes(params[0]) ? 1 : 0,
        rows: [patientId, otherPatientId].includes(params[0])
          ? [{ id: params[0], name: "Patient", homeBranchName: "Imus City / Cavite" }]
          : []
      };
    }
    if (sql.includes("FROM clinic_messages WHERE")) return { rows: [] };
    if (sql.includes("INSERT INTO clinic_messages")) return { rows: [{ body: params[4], senderRole: params[3] }] };
    if (sql.includes('admin_level AS "adminLevel"') && sql.includes("FROM users WHERE id")) {
      return { rows: [{ branchId: "baguio", adminLevel: params[1] === "admin" ? "main" : null, role: params[1] }] };
    }
    if (sql.includes("FROM branches ORDER BY name")) return { rows: [{ id: "baguio", name: "Baguio City" }, { id: "cavite", name: "Cavite" }] };
    if (sql.includes("FROM branches WHERE id = $1")) {
      const names = { baguio: "Baguio City", cavite: "Cavite" };
      return names[params[0]] ? { rows: [{ id: params[0], name: names[params[0]] }] } : { rows: [] };
    }
    if (sql.includes("SELECT user_id, data, branch_id")) {
      return params[0] === "APT-1"
        ? { rowCount: 1, rows: [{ user_id: patientId, branch_id: "baguio", data: state.appointments[0] }] }
        : { rowCount: 0, rows: [] };
    }
    if (sql.includes("SELECT state FROM user_state")) return { rows: [{ state }] };
    if (sql.includes("INSERT INTO user_state")) state = JSON.parse(params[1]);
    if (sql.includes("FROM users WHERE role = 'user'")) return { rows: [{ id: patientId, name: "Patient", isSubscribed: true, packageName: "Plan" }] };
    return { rows: [], rowCount: 1 };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    const role = req.get("x-test-role");
    req.session = { user: role ? { role, id: role === "user" ? patientId : staffId, name: role === "user" ? "" : "Maria Staff" } : null };
    next();
  });
  app.use(clinicRoutes(pool));
  const server = app.listen(0, "127.0.0.1");
  return {
    calls,
    state: () => state,
    server,
    async request(path, role, options = {}) {
      if (!server.listening) await new Promise(resolve => server.once("listening", resolve));
      const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
        ...options,
        headers: { "content-type": "application/json", ...(role ? { "x-test-role": role } : {}) }
      });
      return { status: response.status, body: response.status === 204 ? null : await response.json() };
    }
  };
}

test("patient directory and appointments require staff and omit personal fields", async t => {
  const app = fixture();
  t.after(() => app.server.close());
  assert.equal((await app.request("/staff/patients", "user")).status, 403);
  assert.equal((await app.request("/staff/appointments", "user")).status, 403);
  const result = await app.request("/staff/patients?search=Pat", "staff");
  assert.deepEqual(result.body.patients[0], { id: patientId, name: "Patient", isSubscribed: true, packageName: "Plan" });
  const sql = app.calls.find(call => call.sql.includes("FROM users WHERE role = 'user'")).sql;
  assert.doesNotMatch(sql, /\b(email|phone|age|health_profile)\b/i);
});

test("patients message a chosen branch and only see that branch's thread", async t => {
  const app = fixture();
  t.after(() => app.server.close());
  assert.equal((await app.request(`/messages?patientId=${otherPatientId}&branchId=cavite`, "user")).status, 200);
  const read = app.calls.find(call => call.sql.includes("FROM clinic_messages WHERE"));
  assert.deepEqual(read.params, [patientId, "cavite"]);
  assert.equal((await app.request("/messages", "user")).body.branch, null);
  assert.equal((await app.request("/messages?branchId=unknown", "user")).status, 400);
  const sent = await app.request("/messages", "user", {
    method: "POST", body: JSON.stringify({ patientId: otherPatientId, branchId: "baguio", body: " Hello " })
  });
  assert.equal(sent.status, 201);
  const insert = app.calls.find(call => call.sql.includes("INSERT INTO clinic_messages"));
  assert.equal(insert.params[1], patientId);
  assert.equal(insert.params[4], "Hello");
  assert.equal(insert.params[5], "baguio");
  assert.equal(insert.params[6], "Patient");
  assert.equal((await app.request("/messages", "user", { method: "POST", body: JSON.stringify({ branchId: "baguio", body: " " }) })).status, 400);
  assert.equal((await app.request("/messages", "user", { method: "POST", body: JSON.stringify({ branchId: "baguio", body: "x".repeat(2001) }) })).status, 400);
  assert.equal((await app.request("/messages", null)).status, 403);
  assert.equal((await app.request("/messages?patientId=invalid", "staff")).status, 400);
});

test("staff reply in their assigned branch with their name and cannot access other branches", async t => {
  const app = fixture();
  t.after(() => app.server.close());
  const reply = await app.request("/messages", "staff", { method: "POST", body: JSON.stringify({ patientId: otherPatientId, body: "Reply" }) });
  assert.equal(reply.status, 201);
  const insert = app.calls.find(call => call.sql.includes("INSERT INTO clinic_messages"));
  assert.equal(insert.params[3], "staff");
  assert.equal(insert.params[5], "baguio");
  assert.equal(insert.params[6], "Maria Staff");
  assert.equal((await app.request(`/messages?patientId=${patientId}&branchId=cavite`, "staff")).status, 403);
  assert.equal((await app.request("/staff/conversations?branchId=cavite", "staff")).status, 403);
  const thread = await app.request(`/messages?patientId=${patientId}`, "staff");
  assert.deepEqual(thread.body.branches, [{ id: "baguio", name: "Baguio City" }]);
  assert.equal(thread.body.patient.homeBranchName, "Imus City / Cavite");
});

test("only admins can update and delete appointments, synchronizing patient state", async t => {
  const app = fixture();
  t.after(() => app.server.close());
  const body = JSON.stringify({ scheduledAt: "2027-01-03T08:30:00.000Z", status: "Confirmed" });
  assert.equal((await app.request("/admin/appointments/APT-1", "staff", { method: "PUT", body })).status, 403);
  assert.equal((await app.request("/admin/appointments/APT-1", "staff", { method: "DELETE" })).status, 403);
  assert.equal((await app.request("/admin/appointments/APT-1", "admin", { method: "PUT", body: JSON.stringify({ scheduledAt: "invalid", status: "Confirmed" }) })).status, 400);
  assert.equal((await app.request("/admin/appointments/APT-1", "admin", { method: "PUT", body: JSON.stringify({ scheduledAt: "2027-01-03T08:30:00Z", status: "Invalid" }) })).status, 400);
  assert.equal((await app.request("/admin/appointments/missing", "admin", { method: "DELETE" })).status, 404);
  assert.equal((await app.request("/admin/appointments/APT-1", "admin", { method: "PUT", body })).status, 204);
  assert.equal(app.state().appointments[0].date, "2027-01-03T08:30:00.000Z");
  assert.equal(app.state().appointments[0].status, "Confirmed");
  assert.equal((await app.request("/admin/appointments/APT-1", "admin", { method: "DELETE" })).status, 204);
  assert.deepEqual(app.state().appointments, []);
  assert.ok(app.calls.some(call => call.sql.includes("INSERT INTO audit_events")));
});
