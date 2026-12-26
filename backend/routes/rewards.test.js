import assert from "node:assert/strict";
import test from "node:test";
import express from "express";

process.env.DATABASE_URL = "postgresql://test:test@localhost/test";
const { pool } = await import("../db/pool.js");
const { default: apiRoutes } = await import("./api.js");
const { default: authRoutes } = await import("./auth.js");

async function startApp(t, query) {
  const originalConnect = pool.connect;
  pool.connect = async () => ({ query, release() {} });
  t.after(() => { pool.connect = originalConnect; });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = {
      user: req.get("x-role") ? { id: "patient-id", name: "Staff", role: req.get("x-role") } : null,
      regenerate(callback) { callback(); },
      save(callback) { callback(); }
    };
    next();
  });
  app.use("/auth", authRoutes);
  app.use(apiRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, body, role) => fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(role ? { "x-role": role } : {}) },
    body: JSON.stringify(body)
  });
}

test("registration validates codes and records the referral without paying points yet", async t => {
  const direct = "11111111-1111-4111-8111-111111111111";
  const indirect = "22222222-2222-4222-8222-222222222222";
  const totals = new Map([[direct, 10], [indirect, 20]]);
  const calls = [];
  let inserted;
  let referrals = 0;
  let directEligible = true;
  const request = await startApp(t, async (sql, params = []) => {
    calls.push(sql);
    if (sql.includes("SELECT id, referred_by_user_id")) {
      return { rows: params[0] === "COMDX-VALID" ? [{ id: direct, referred_by_user_id: indirect }] : [] };
    }
    if (sql.includes("FROM users WHERE id = ANY")) {
      return { rows: [{ id: direct, eligible: directEligible }, { id: indirect, eligible: true }].filter(row => params[0].includes(row.id)) };
    }
    if (sql.includes("INSERT INTO users")) {
      inserted = params;
      return { rows: [{ id: params[0], referral_code: params[8] }] };
    }
    if (sql.includes("INSERT INTO referrals")) referrals++;
    if (sql.includes("UPDATE users SET points = points +")) {
      totals.set(params[0], totals.get(params[0]) + params[1]);
      return { rows: [{ points: totals.get(params[0]) }] };
    }
    return { rows: [] };
  });
  const account = { name: "New Patient", email: "new@example.test", username: "new", password: "password123", phone: "09171234567", branchId: "baguio", privacyConsent: true, guidelinesAccepted: true, age: 30 };
  assert.equal((await request("/auth/register", { ...account, branchId: undefined })).status, 400);
  assert.equal(inserted, undefined);
  const malformed = await request("/auth/register", { ...account, referralCode: "wrong" });
  assert.equal(malformed.status, 400);
  const unknown = await request("/auth/register", { ...account, referralCode: "COMDX-MISSING" });
  assert.equal(unknown.status, 400);
  assert.equal(inserted, undefined);
  assert.ok(calls.includes("ROLLBACK"));
  const response = await request("/auth/register", { ...account, referralCode: "comdx-valid" });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).referredBy, "COMDX-VALID");
  assert.match(inserted[8], /^COMDX-\d{9}$/);
  assert.equal(inserted[5], "09171234567");
  assert.equal(inserted[6], "baguio");
  assert.equal(inserted[9], direct);
  assert.equal(inserted[10], 0);
  assert.equal(referrals, 1);
  assert.equal(totals.get(direct), 10, "points wait for the pass to be activated");
  assert.equal(totals.get(indirect), 20);
  directEligible = false;
  assert.equal((await request("/auth/register", { ...account, referralCode: "COMDX-VALID" })).status, 201);
  assert.equal(totals.get(direct), 10);
  assert.equal(totals.get(indirect), 20);
  assert.equal((await request("/auth/register", account)).status, 201);
  assert.equal(inserted[9], null);
  assert.equal(totals.get(indirect), 20);
});

test("service claims use server prices and rejection refunds only once", async t => {
  let points = 500;
  let active = true;
  let staffBranch = "baguio";
  let claim;
  let state = { transactions: [] };
  const calls = [];
  const request = await startApp(t, async (sql, params = []) => {
    calls.push(sql);
    if (sql.includes("active_subscription") && sql.includes("FROM users")) {
      return { rows: [{ id: "patient-id", name: "Patient", email: "patient@example.test", points, active_subscription: active }] };
    }
    if (sql.includes("SELECT name FROM branches")) return { rows: [{ name: "Baguio City" }] };
    if (sql.includes("UPDATE users SET points = $2")) points = params[1];
    if (sql.includes("INSERT INTO redemption_claims")) claim = JSON.parse(params[3]);
    if (sql.includes("SELECT state FROM user_state")) return { rows: [{ state }] };
    if (sql.includes("INSERT INTO user_state")) state = JSON.parse(params[1]);
    if (sql.includes("admin_level AS") && sql.includes("FROM users WHERE id")) {
      return { rows: [{ branchId: staffBranch, adminLevel: null, role: "staff" }] };
    }
    if (sql.includes("SELECT * FROM redemption_claims")) {
      return claim && claim.claimCode === params[0]
        ? { rowCount: 1, rows: [{ claim_code: claim.claimCode, user_id: "patient-id", branch_id: "baguio", status: claim.status, data: { ...claim } }] }
        : { rowCount: 0, rows: [] };
    }
    if (sql.includes("UPDATE redemption_claims")) claim = JSON.parse(params[2]);
    if (sql.includes("UPDATE users SET points = points +")) {
      points += params[1];
      return { rows: [{ points }] };
    }
    return { rows: [], rowCount: 0 };
  });
  assert.equal((await request("/rewards/service-claims", { serviceId: "bleeding-platelet", branchId: "baguio" }, "staff")).status, 403);
  assert.equal((await request("/rewards/service-claims", { serviceId: "unknown", branchId: "baguio" }, "user")).status, 400);
  assert.equal((await request("/rewards/service-claims", { serviceId: "bleeding-platelet", branchId: "other" }, "user")).status, 400);
  active = false;
  assert.equal((await request("/rewards/service-claims", { serviceId: "bleeding-platelet", branchId: "baguio" }, "user")).status, 403);
  active = true;
  points = 100;
  assert.equal((await request("/rewards/service-claims", { serviceId: "bleeding-platelet", branchId: "baguio" }, "user")).status, 409);
  points = 500;
  const response = await request("/rewards/service-claims", { serviceId: "bleeding-platelet", branchId: "baguio", pointsCost: 1 }, "user");
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.claim.pointsCost, 150);
  assert.equal(result.points, 350);
  staffBranch = "cavite";
  assert.equal((await request(`/staff/claims/${claim.claimCode}`, { decision: "Approved" }, "staff")).status, 403);
  staffBranch = "baguio";
  assert.equal(state.transactions[0].status, "Pending Staff Verification");
  assert.equal((await request(`/staff/claims/${claim.claimCode}`, { decision: "Rejected" }, "staff")).status, 200);
  assert.equal(points, 500);
  assert.equal(state.points, 500);
  assert.equal(state.transactions[0].status, "Rejected");
  assert.equal((await request(`/staff/claims/${claim.claimCode}`, { decision: "Rejected" }, "staff")).status, 409);
  assert.equal(points, 500);
  assert.ok(!calls.some(sql => sql.includes("UPDATE medicines")));
  const second = await request("/rewards/service-claims", { serviceId: "bleeding-platelet", branchId: "baguio" }, "user");
  assert.equal(second.status, 201);
  assert.equal((await request(`/staff/claims/${claim.claimCode}`, { decision: "Approved" }, "staff")).status, 200);
  assert.equal(points, 350);
  assert.equal(state.transactions[0].status, "Approved");
  assert.equal((await request("/pharmacy/claims", {}, "user")).status, 503);
  assert.equal((await request("/pharmacy/referrals", {}, "user")).status, 404);
});
