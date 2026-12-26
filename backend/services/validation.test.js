import assert from "node:assert/strict";
import test from "node:test";
import { availableUsername, isCalendarDate, timePattern } from "./validation.js";
import { clientIp } from "./client-ip.js";

test("dates and times that do not exist are rejected", () => {
  assert.equal(isCalendarDate("2028-02-29"), true);
  for (const value of ["2027-02-29", "2027-02-31", "2027-13-01", "2027-1-1", ""]) assert.equal(isCalendarDate(value), false, value);
  assert.equal(timePattern.test("23:59"), true);
  for (const value of ["24:00", "99:99", "9:00"]) assert.equal(timePattern.test(value), false, value);
});

test("a taken username gets a number instead of blocking the sign-up", async () => {
  const taken = new Set(["juan", "juan-2"]);
  const db = { query: async (_sql, [name]) => ({ rows: taken.has(name) ? [{}] : [] }) };
  assert.equal(await availableUsername(db, "maria"), "maria");
  assert.equal(await availableUsername(db, "juan"), "juan-3");
});

test("the visitor address comes from Cloudflare only on Render", t => {
  const request = { ip: "10.0.0.1", get: () => "203.0.113.9" };
  const before = process.env.RENDER;
  t.after(() => { if (before === undefined) delete process.env.RENDER; else process.env.RENDER = before; });
  delete process.env.RENDER;
  assert.equal(clientIp(request), "10.0.0.1");
  process.env.RENDER = "true";
  assert.equal(clientIp(request), "203.0.113.9");
});
