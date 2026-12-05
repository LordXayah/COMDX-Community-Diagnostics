import assert from "node:assert/strict";
import test from "node:test";

process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/comdx";
const { validateAdminSnapshot } = await import("./state-service.js");

const validSnapshot = () => ({
  managedUsers: [],
  renewalHistory: [],
  packages: [],
  medicines: [],
  announcements: [],
  directNotifications: [],
  broadcastNotifications: [],
  branchServices: { baguio: [] },
  redemptionQueue: []
});

test("accepts a complete admin snapshot", () => {
  const snapshot = validSnapshot();
  assert.equal(validateAdminSnapshot(snapshot), snapshot);
});

test("rejects malformed or oversized admin state", () => {
  const missingField = validSnapshot();
  delete missingField.packages;
  assert.throws(() => validateAdminSnapshot(missingField), /packages/);

  const oversized = validSnapshot();
  oversized.managedUsers = Array(20_001).fill({});
  assert.throws(() => validateAdminSnapshot(oversized), /too large/);
});

test("requires branch services and the redemption queue", () => {
  const missingServices = validSnapshot();
  missingServices.branchServices = [];
  assert.throws(() => validateAdminSnapshot(missingServices), /branch services/);
});
