import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { pool } from "../db/pool.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getBootstrap, saveAdminSnapshot, savePatientProfile } from "../services/state-service.js";
import { demoAuthEnabled } from "../demo-auth.js";
import { rewardServices } from "../services/reward-catalog.js";
import { branchAccess } from "../services/branch-scope.js";


const router = Router();
const branchIds = new Set(["baguio", "la-trinidad", "cavite", "la-union", "pampanga"]);
const periods = new Set(["daily", "weekly", "monthly", "total"]);
const paymentMethods = new Set(["GCash", "Maya", "Credit / Debit Card", "Clinic Over-the-Counter"]);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function mainAdminOnly(req, res, next) {
  if (req.session.user?.role !== "admin") return res.status(403).json({ error: "Main Admin access required." });
  const result = await pool.query(
    "SELECT admin_level FROM users WHERE id = $1 AND role = 'admin'",
    [req.session.user.id]
  );
  if (result.rows[0]?.admin_level !== "main") {
    return res.status(403).json({ error: "Only the permanent Main Admin can perform this action." });
  }
  next();
}

function isValidDate(value) {
  const date = new Date(value);
  return !Number.isNaN(date.getTime());
}

async function loadUserState(client, userId) {
  const result = await client.query("SELECT state FROM user_state WHERE user_id = $1 FOR UPDATE", [userId]);
  return result.rows[0]?.state || {};
}

async function storeUserState(client, userId, state) {
  await client.query(`
    INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)
    ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()
  `, [userId, JSON.stringify(state)]);
}

router.get("/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", database: "connected" });
});

router.get("/bootstrap", async (req, res) => {
  const bootstrap = await getBootstrap(req.session.user || null);
  if (bootstrap.sessionUser) {
    req.session.user = {
      id: bootstrap.sessionUser.id,
      role: bootstrap.sessionUser.role,
      name: bootstrap.sessionUser.name,
      authVersion: req.session.user.authVersion
    };
  }
  res.json({ ...bootstrap, rewardServices, demoAuthEnabled: demoAuthEnabled() });
});

router.get("/me", requireAuth, async (req, res) => {
  const bootstrap = await getBootstrap(req.session.user);
  res.json({ user: bootstrap.sessionUser, state: bootstrap.userState || {} });
});

router.put("/state/admin", requireRole("admin"), mainAdminOnly, async (req, res) => {
  await saveAdminSnapshot(req.session.user.id, req.body?.state);
  res.status(204).end();
});

router.put("/state/me", requireRole("user"), async (req, res) => {
  await savePatientProfile(req.session.user.id, req.body);
  const result = await pool.query("SELECT id, email, username, name, age, phone, role, branch_id FROM users WHERE id = $1", [req.session.user.id]);
  const user = result.rows[0];
  req.session.user = { ...req.session.user, id: user.id, role: user.role };
  res.json({ user });
});

router.post("/admin/users", requireRole("admin"), async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const branchId = String(req.body?.branchId || "");
  const role = String(req.body?.role || "user");
  const requestedAdminLevel = role === "admin"
    ? String(req.body?.adminLevel || "secondary")
    : null;
  const age = req.body?.age === "" || req.body?.age == null ? null : Number(req.body.age);
  const phone = String(req.body?.phone || "").trim();
  if (name.length < 2 || name.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      username.length < 2 || username.length > 80 || password.length < 8 || password.length > 200 ||
      !branchIds.has(branchId) || !["user", "staff", "admin"].includes(role) ||
      (age !== null && (!Number.isInteger(age) || age < 0 || age > 125)) ||
      phone.length > 40) {
    return res.status(400).json({ error: "Enter a valid account name, email, username, branch, role, and password (at least 8 characters)." });
  }
  const actorResult = await pool.query(
    "SELECT admin_level AS \"adminLevel\", branch_id AS \"branchId\" FROM users WHERE id = $1 AND role = 'admin'",
    [req.session.user.id]
  );
  const actor = actorResult.rows[0];
  if (!actor) return res.status(403).json({ error: "Admin access is required." });
  if (role === "admin" && actor.adminLevel !== "main") {
    return res.status(403).json({ error: "Only a Main Admin can create another administrator." });
  }
  if (role === "admin" && !["main", "secondary"].includes(requestedAdminLevel)) {
    return res.status(400).json({ error: "Choose Main Admin or Secondary Admin." });
  }
  if (actor.adminLevel === "secondary" && actor.branchId !== branchId) {
    return res.status(403).json({ error: "You can only create accounts for your assigned branch." });
  }
  const id = randomUUID();
  const referralCode = `COMDX-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  const passwordHash = await bcrypt.hash(password, 12);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(`
      INSERT INTO users (id, email, username, password_hash, name, age, phone, role, branch_id, referral_code, admin_level)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id, email, username, name, age, phone, role, branch_id AS "branchId",
        admin_level AS "adminLevel",
        referral_code AS "referralCode", is_subscribed AS "isSubscribed",
        package_id AS "packageId", package_name AS "packageName", joined_at AS "joinedAt",
        first_subscribed_at AS "firstSubscribedAt",
        first_subscription_branch_id AS "firstSubscriptionBranchId",
        subscription_expires_at AS "subscriptionExpiresAt",
        renewal_count AS "renewalCount", points, status
    `, [id, email, username, passwordHash, name, age, phone, role, branchId, referralCode, requestedAdminLevel]);
    await client.query("INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)", [
      id,
      JSON.stringify({ referrals: [], appointments: [], medicalHistory: [], transactions: [], preferredLanguage: "en" })
    ]);
    await client.query(`
      INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id, branch_id, details)
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
    `, [
      randomUUID(), req.session.user.id, `${role}.created`,
      role, id, branchId, JSON.stringify({ email })
    ]);
    await client.query("COMMIT");
    res.status(201).json({ user: result.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return res.status(409).json({ error: "An account already uses that email or username." });
    }
    throw error;
  } finally {
    client.release();
  }
});

router.delete("/admin/users/:id", requireRole("admin"), mainAdminOnly, async (req, res) => {
  const targetId = String(req.params.id || "");
  if (!uuidPattern.test(targetId)) return res.status(400).json({ error: "Choose a valid Main Admin account." });
  if (targetId === req.session.user.id) {
    return res.status(409).json({ error: "A Main Admin cannot revoke their own account." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const activeMainAdmins = await client.query(`
      SELECT id FROM users
      WHERE role = 'admin' AND admin_level = 'main' AND status = 'Active'
      FOR UPDATE
    `);
    if (activeMainAdmins.rows.length <= 1) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "The final Main Admin cannot be revoked." });
    }
    const target = await client.query(`
      SELECT id, name, email FROM users
      WHERE id = $1 AND role = 'admin' AND admin_level = 'main' AND status = 'Active'
      FOR UPDATE
    `, [targetId]);
    if (!target.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Active Main Admin account not found." });
    }
    await client.query(`
      UPDATE users
      SET status = 'Inactive', auth_version = auth_version + 1, updated_at = now()
      WHERE id = $1
    `, [targetId]);
    await client.query(`
      INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id, branch_id, details)
      VALUES ($1, $2, 'admin.revoked', 'admin', $3, NULL, $4::jsonb)
    `, [
      randomUUID(), req.session.user.id, targetId,
      JSON.stringify({ email: target.rows[0].email, name: target.rows[0].name })
    ]);
    await client.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.put("/admin/medicines/:id", requireRole("admin"), mainAdminOnly, async (req, res) => {
  const id = String(req.params.id || "").slice(0, 100);
  const name = String(req.body?.name || "").trim();
  const category = String(req.body?.category || "").trim();
  const pointsCost = Number(req.body?.pointsCost);
  const stock = Number(req.body?.stock);
  const branchIdsForMedicine = Array.isArray(req.body?.branchIds)
    ? [...new Set(req.body.branchIds.filter(branchId => branchIds.has(branchId)))]
    : [];
  if (!id || !name || name.length > 160 || !category || category.length > 100 ||
      !Number.isInteger(pointsCost) || pointsCost < 10 || !Number.isInteger(stock) || stock < 0 ||
      branchIdsForMedicine.length === 0) {
    return res.status(400).json({ error: "Enter valid medicine details and select at least one branch." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      INSERT INTO medicines (id, name, category, points_cost, stock, exclusivity, icon)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category,
        points_cost = EXCLUDED.points_cost, stock = EXCLUDED.stock,
        exclusivity = EXCLUDED.exclusivity, icon = EXCLUDED.icon, updated_at = now()
    `, [
      id, name, category, pointsCost, stock,
      String(req.body?.exclusivity || "COMDX Clinic Pharmacy Only").slice(0, 160),
      String(req.body?.icon || "pill").slice(0, 80)
    ]);
    await client.query("DELETE FROM branch_medicines WHERE medicine_id = $1", [id]);
    for (const branchId of branchIdsForMedicine) {
      await client.query(
        "INSERT INTO branch_medicines (branch_id, medicine_id) VALUES ($1, $2)",
        [branchId, id]
      );
    }
    await client.query(`
      INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id, details)
      VALUES ($1, $2, 'medicine.saved', 'medicine', $3, $4::jsonb)
    `, [randomUUID(), req.session.user.id, id, JSON.stringify({ branchIds: branchIdsForMedicine })]);
    await client.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.delete("/admin/medicines/:id", requireRole("admin"), mainAdminOnly, async (req, res) => {
  const id = String(req.params.id || "").slice(0, 100);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const medicine = await client.query("SELECT id FROM medicines WHERE id = $1 FOR UPDATE", [id]);
    if (!medicine.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Medicine not found." });
    }
    const pendingClaim = await client.query(
      "SELECT 1 FROM redemption_claims WHERE status = 'Pending' AND data->>'medicineId' = $1 LIMIT 1",
      [id]
    );
    if (pendingClaim.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This medicine cannot be removed while a claim is awaiting staff verification." });
    }
    await client.query("DELETE FROM branch_medicines WHERE medicine_id = $1", [id]);
    await client.query("DELETE FROM medicines WHERE id = $1", [id]);
    await client.query(`
      INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id)
      VALUES ($1, $2, 'medicine.deleted', 'medicine', $3)
    `, [randomUUID(), req.session.user.id, id]);
    await client.query("COMMIT");
    res.status(204).end();
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.post("/notifications/read", requireAuth, async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(id => typeof id === "string").slice(0, 500) : [];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const state = await loadUserState(client, req.session.user.id);
    state.readNotificationIds = Array.from(new Set([...(state.readNotificationIds || []), ...ids]));
    await storeUserState(client, req.session.user.id, state);
    await client.query(
      "UPDATE notifications SET read_at = now() WHERE recipient_user_id = $1 AND id = ANY($2::text[])",
      [req.session.user.id, ids]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  res.status(204).end();
});

router.get("/calendar-events", requireAuth, async (_req, res) => {
  const result = await pool.query(`
    SELECT e.id, e.branch_id AS "branchId", b.name AS branch, e.title,
      e.event_date AS date, e.start_time AS "startTime", e.end_time AS "endTime",
      e.audience, e.location, e.topic, e.registration_url AS "registrationUrl"
    FROM calendar_events e
    JOIN branches b ON b.id = e.branch_id
    ORDER BY e.event_date, e.start_time NULLS LAST, e.title
  `);
  res.json({ events: result.rows });
});

router.post("/calendar-events", requireRole("staff", "admin"), async (req, res) => {
  const requestedBranchId = String(req.body?.branchId || "");
  const access = await branchAccess(pool, req.session.user, requestedBranchId);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const branchId = access.restricted ? access.branchId : requestedBranchId;
  const title = String(req.body?.title || "").trim();
  const date = String(req.body?.date || "");
  const startTime = String(req.body?.startTime || "");
  const endTime = String(req.body?.endTime || "");
  const audience = String(req.body?.audience || "General Public").trim();
  const location = String(req.body?.location || "").trim();
  const topic = String(req.body?.topic || "").trim();
  const registrationUrl = String(req.body?.registrationUrl || "").trim();
  if (!branchIds.has(branchId) || title.length < 2 || title.length > 200 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00`).getTime()) ||
      (startTime && !/^\d{2}:\d{2}$/.test(startTime)) ||
      (endTime && !/^\d{2}:\d{2}$/.test(endTime)) ||
      (startTime && endTime && endTime <= startTime) ||
      audience.length > 120 || location.length > 300 || topic.length > 500 ||
      registrationUrl.length > 2000) {
    return res.status(400).json({ error: "Enter valid calendar event details, branch, and times." });
  }
  if (registrationUrl) {
    try {
      const url = new URL(registrationUrl);
      if (url.protocol !== "https:") throw new Error("Registration links must use HTTPS.");
    } catch {
      return res.status(400).json({ error: "Registration link must be a valid HTTPS URL." });
    }
  }
  const result = await pool.query(`
    INSERT INTO calendar_events (
      id, branch_id, title, event_date, start_time, end_time, audience,
      location, topic, registration_url, created_by_user_id
    ) VALUES ($1, $2, $3, $4::date, $5::time, $6::time, $7, $8, $9, $10, $11)
    RETURNING id, branch_id AS "branchId", title, event_date AS date,
      start_time AS "startTime", end_time AS "endTime", audience, location, topic,
      registration_url AS "registrationUrl"
  `, [
    randomUUID(), branchId, title, date, startTime || null, endTime || null,
    audience, location, topic, registrationUrl, req.session.user.id
  ]);
  const branch = access.branches.find(item => item.id === branchId);
  res.status(201).json({ event: { ...result.rows[0], branch: branch?.name || branchId } });
});

router.delete("/calendar-events/:id", requireRole("staff", "admin"), async (req, res) => {
  const id = String(req.params.id || "");
  if (!uuidPattern.test(id)) return res.status(400).json({ error: "Choose a valid calendar event." });
  const access = await branchAccess(pool, req.session.user);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const result = await pool.query(
    "DELETE FROM calendar_events WHERE id = $1 AND ($2::text IS NULL OR branch_id = $2) RETURNING id",
    [id, access.restricted ? access.branchId : null]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Calendar event not found for your branch." });
  res.status(204).end();
});

router.post("/appointments", requireRole("user"), async (req, res) => {
  const branchId = String(req.body?.branchId || "");
  const serviceId = String(req.body?.serviceId || "");
  const date = String(req.body?.date || "");
  const time = String(req.body?.time || "");
  if (!branchIds.has(branchId) || !serviceId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    return res.status(400).json({ error: "Select a valid service, branch, date, and time." });
  }
  const scheduledAt = new Date(`${date}T${time}:00`);
  if (Number.isNaN(scheduledAt.getTime()) || scheduledAt <= new Date()) {
    return res.status(400).json({ error: "Choose an appointment time in the future." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const serviceResult = await client.query(
      "SELECT s.id, s.name, s.price, b.name AS branch_name FROM services s JOIN branches b ON b.id = s.branch_id WHERE s.id = $1 AND s.branch_id = $2 AND s.active = true",
      [serviceId, branchId]
    );
    if (!serviceResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "That service is not available at the selected branch." });
    }
    const service = serviceResult.rows[0];
    const id = `APT-${randomUUID().slice(0, 8).toUpperCase()}`;
    const appointment = {
      id,
      doctor: service.name,
      service: service.name,
      branch: service.branch_name,
      date: `${date} at ${time}`,
      fee: `₱${Number(service.price).toLocaleString()} · Awaiting confirmation`,
      status: "Requested"
    };
    await client.query(`
      INSERT INTO appointments (id, user_id, branch_id, service_id, service_name, scheduled_at, fee, data)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
    `, [id, req.session.user.id, branchId, serviceId, service.name, scheduledAt, service.price, JSON.stringify(appointment)]);
    const state = await loadUserState(client, req.session.user.id);
    state.appointments = [appointment, ...(state.appointments || [])];
    await storeUserState(client, req.session.user.id, state);
    await client.query("COMMIT");
    res.status(201).json({ appointment });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.post("/appointments/free-checkup", requireRole("user"), async (req, res) => {
  const date = String(req.body?.date || "");
  const department = String(req.body?.department || "").trim().slice(0, 120);
  const checkupDate = new Date(`${date}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(checkupDate.getTime()) ||
      checkupDate < today || !department) {
    return res.status(400).json({ error: "Choose a valid date and clinic department." });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query("SELECT * FROM users WHERE id = $1 FOR UPDATE", [req.session.user.id]);
    const user = userResult.rows[0];
    if (!user?.is_subscribed || new Date(user.subscription_expires_at) <= new Date()) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "An active subscription is required to use free check-ups." });
    }
    const state = await loadUserState(client, user.id);
    const subscription = state.subscription || {
      packageId: user.package_id,
      packageName: user.package_name,
      memberId: `COMDX-${user.id.slice(0, 10)}`,
      expiresAt: user.subscription_expires_at,
      totalCheckups: 12,
      usedCheckups: 0
    };
    if (Number(subscription.usedCheckups) >= Number(subscription.totalCheckups || 12)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "All 12 annual free check-up credits have been used." });
    }
    subscription.usedCheckups = Number(subscription.usedCheckups) + 1;
    const appointment = {
      id: `APT-${randomUUID().slice(0, 8).toUpperCase()}`,
      doctor: department,
      date,
      fee: `₱0.00 (Free Credit #${subscription.usedCheckups})`
    };
    const medicalRecord = {
      id: `MED-${randomUUID().slice(0, 8).toUpperCase()}`,
      date,
      service: `${department} (Free Credit #${subscription.usedCheckups})`,
      doctor: "COMDX Attending Physician",
      coveredBy: "Annual Care Pass (Free)",
      vitals: "Scheduled • Pre-visit intake ready",
      diagnosis: "Upcoming scheduled consultation",
      prescription: "To be updated after visit"
    };
    const branchId = user.branch_id || "baguio";
    await client.query(`
      INSERT INTO appointments (id, user_id, branch_id, service_name, scheduled_at, fee, data)
      VALUES ($1, $2, $3, $4, $5, 0, $6::jsonb)
    `, [
      appointment.id,
      user.id,
      branchId,
      department,
      new Date(`${date}T12:00:00`),
      JSON.stringify(appointment)
    ]);
    state.subscription = subscription;
    state.appointments = [appointment, ...(state.appointments || [])];
    state.medicalHistory = [medicalRecord, ...(state.medicalHistory || [])];
    await storeUserState(client, user.id, state);
    await client.query("COMMIT");
    res.status(201).json({ appointment, medicalRecord, subscription });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.post("/subscriptions", requireRole("user"), async (req, res) => {
  const packageId = String(req.body?.packageId || "");
  const branchId = String(req.body?.branchId || "");
  const method = String(req.body?.method || "").slice(0, 80);
  if (!branchIds.has(branchId) || !packageId || !paymentMethods.has(method)) {
    return res.status(400).json({ error: "Select a valid package, branch, and payment method." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query("SELECT * FROM users WHERE id = $1 FOR UPDATE", [req.session.user.id]);
    const user = userResult.rows[0];
    const packageResult = await client.query(`
      SELECT p.* FROM packages p
      JOIN branch_packages bp ON bp.package_id = p.id
      WHERE p.id = $1 AND bp.branch_id = $2
    `, [packageId, branchId]);
    if (!packageResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "That package is not available at the selected branch." });
    }
    const pkg = packageResult.rows[0];
    const now = new Date();
    const previousExpiry = user.subscription_expires_at ? new Date(user.subscription_expires_at) : null;
    const activeSubscription = Boolean(user.is_subscribed && previousExpiry && previousExpiry > now);
    const expiredRenewal = Boolean(previousExpiry && previousExpiry < now);
    const regularPrice = Number(pkg.regular_price);
    const discount = activeSubscription ? Math.round(regularPrice * Number(pkg.subscriber_discount_pct) / 100) : 0;
    const amount = regularPrice - discount;
    const expiresAt = new Date(now);
    expiresAt.setUTCFullYear(expiresAt.getUTCFullYear() + 1);
    expiresAt.setUTCHours(23, 59, 59, 999);

    const state = await loadUserState(client, user.id);
    const memberId = state.subscription?.memberId || `COMDX-${randomUUID().slice(0, 12).toUpperCase()}`;
    const firstSubscribedAt = user.first_subscribed_at || now;
    const subscriptionId = randomUUID();
    await client.query(`
      INSERT INTO subscriptions (id, user_id, branch_id, package_id, amount, member_id, status, started_at, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8)
    `, [subscriptionId, user.id, branchId, pkg.id, amount, memberId, now, expiresAt]);

    let renewal = null;
    if (expiredRenewal && previousExpiry) {
      renewal = {
        id: `REN-${randomUUID().slice(0, 10).toUpperCase()}`,
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        branchId,
        packageId: pkg.id,
        packageName: pkg.name,
        expiredAt: previousExpiry.toISOString(),
        renewedAt: now.toISOString(),
        amount
      };
      await client.query(`
        INSERT INTO renewals (id, user_id, branch_id, package_id, expired_at, renewed_at, amount)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, [renewal.id, user.id, branchId, pkg.id, previousExpiry, now, amount]);
    }

    const bonusPoints = pkg.id === "pkg-annual-999" ? 150 : 250;
    const points = Number(user.points) + bonusPoints;
    const renewalCount = Number(user.renewal_count) + (expiredRenewal ? 1 : 0);
    await client.query(`
      UPDATE users SET is_subscribed = true, package_id = $2, package_name = $3,
        first_subscribed_at = COALESCE(first_subscribed_at, $4),
        first_subscription_branch_id = COALESCE(first_subscription_branch_id, $5),
        subscription_expires_at = $6, renewal_count = $7, points = $8,
        branch_id = COALESCE(branch_id, $5), updated_at = now()
      WHERE id = $1
    `, [user.id, pkg.id, pkg.name, firstSubscribedAt, branchId, expiresAt, renewalCount, points]);

    const transaction = {
      ref: `TXN-${randomUUID().slice(0, 12).toUpperCase()}`,
      date: now.toLocaleDateString("en-US"),
      item: pkg.name,
      method,
      amount: `₱${amount.toLocaleString()}`,
      discountSaved: discount > 0 ? `Saved ₱${discount.toLocaleString()} (${pkg.subscriber_discount_pct}% OFF)` : "12 Free Check-ups + Up to 50% Discount Unlocked",
      status: "Paid & Active"
    };
    await client.query(`
      INSERT INTO transactions (reference, user_id, branch_id, package_id, item, method, amount, status, data)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
    `, [transaction.ref, user.id, branchId, pkg.id, pkg.name, method, amount, transaction.status, JSON.stringify(transaction)]);
    const notification = {
      id: `subscription-${transaction.ref}`,
      title: `Subscription Activated: ${pkg.name}`,
      message: `Payment of ₱${amount.toLocaleString()} via ${method} confirmed (Ref: ${transaction.ref}). Your annual care benefits are active.`,
      date: now.toLocaleString(),
      createdAt: now.toISOString(),
      read: false
    };
    await client.query(`
      INSERT INTO notifications (id, recipient_user_id, audience, title, message, created_at)
      VALUES ($1, $2, 'Patients', $3, $4, $5)
    `, [notification.id, user.id, notification.title, notification.message, now]);

    const subscription = {
      packageId: pkg.id,
      packageName: pkg.name,
      memberId,
      validUntil: expiresAt.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }),
      expiresAt: expiresAt.toISOString(),
      totalCheckups: 12,
      usedCheckups: activeSubscription ? Number(state.subscription?.usedCheckups || 0) : 0
    };
    state.subscription = subscription;
    state.isSubscribed = true;
    state.points = points;
    state.firstSubscribedAt = firstSubscribedAt;
    state.firstSubscriptionBranchId = user.first_subscription_branch_id || branchId;
    state.renewalCount = renewalCount;
    state.transactions = [transaction, ...(state.transactions || [])];
    await storeUserState(client, user.id, state);
    await client.query("COMMIT");
    res.status(201).json({ subscription, transaction, notification, renewal, points, firstSubscribedAt, renewalCount });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.post("/rewards/service-claims", requireRole("user"), async (req, res) => {
  const service = rewardServices.find(item => item.id === req.body?.serviceId);
  const branchId = req.body?.branchId;
  if (!service || !branchIds.has(branchId)) return res.status(400).json({ error: "Select a valid service and branch." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query(`
      SELECT *, (is_subscribed AND subscription_expires_at > now()) AS active_subscription
      FROM users WHERE id = $1 FOR UPDATE
    `, [req.session.user.id]);
    const user = userResult.rows[0];
    if (!user?.active_subscription) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "An active subscription is required to redeem services." });
    }
    if (Number(user.points) < service.pointsCost) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "There are not enough CD points for this service." });
    }
    const branchResult = await client.query("SELECT name FROM branches WHERE id = $1", [branchId]);
    if (!branchResult.rows[0]) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "The selected branch is unavailable." });
    }
    const branchName = branchResult.rows[0].name;
    const claimCode = `SVC-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const points = Number(user.points) - service.pointsCost;
    const claim = {
      claimCode, type: "service", serviceId: service.id, itemName: service.name,
      patientName: user.name, patientEmail: user.email,
      memberId: `COMDX-${user.id.slice(0, 10).toUpperCase()}`,
      pointsCost: service.pointsCost, branchId, branchName,
      source: `${branchName} Branch`, requestedAt: new Date().toLocaleString(),
      status: "Pending", verifiedBy: null,
      remarks: "Pending staff verification of availability and eligibility"
    };
    const transaction = {
      ref: claimCode, date: new Date().toLocaleDateString("en-US"),
      item: `Service reward: ${service.name}`, method: `CD Points (-${service.pointsCost} pts)`,
      amount: `${service.pointsCost} pts`, discountSaved: branchName, status: "Pending Staff Verification"
    };
    await client.query("UPDATE users SET points = $2, updated_at = now() WHERE id = $1", [user.id, points]);
    await client.query(`
      INSERT INTO redemption_claims (claim_code, user_id, branch_id, status, data)
      VALUES ($1, $2, $3, 'Pending', $4::jsonb)
    `, [claimCode, user.id, branchId, JSON.stringify(claim)]);
    await client.query(`
      INSERT INTO transactions (reference, user_id, branch_id, item, method, amount, status, data)
      VALUES ($1, $2, $3, $4, $5, 0, $6, $7::jsonb)
    `, [claimCode, user.id, branchId, transaction.item, transaction.method, transaction.status, JSON.stringify(transaction)]);
    const state = await loadUserState(client, user.id);
    state.points = points;
    state.transactions = [transaction, ...(state.transactions || [])];
    await storeUserState(client, user.id, state);
    await client.query("COMMIT");
    res.status(201).json({ claim, transaction, points });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.post("/pharmacy/claims", requireRole("user"), async (req, res) => {
  res.status(503).json({ error: "Product rewards are not available yet." });
});

router.post("/staff/claims/:claimCode", requireRole("staff", "admin"), async (req, res) => {
  const decision = req.body?.decision;
  if (!["Approved", "Rejected"].includes(decision)) return res.status(400).json({ error: "Choose Approved or Rejected." });
  const client = await pool.connect();
  try {
    const access = await branchAccess(client, req.session.user);
    if (access.error) return res.status(access.status).json({ error: access.error });
    await client.query("BEGIN");
    const result = await client.query("SELECT * FROM redemption_claims WHERE claim_code = $1 FOR UPDATE", [req.params.claimCode]);
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Claim not found." });
    }
    const row = result.rows[0];
    if (access.restricted && access.branchId !== row.branch_id) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "This claim belongs to another branch." });
    }
    if (row.status !== "Pending") {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This claim has already been processed." });
    }
    const claim = row.data;
    claim.status = decision;
    claim.verifiedBy = `${req.session.user.name || "Clinic Staff"} (${req.session.user.role})`;
    claim.remarks = decision === "Approved"
      ? (claim.type === "service" ? `Approved at ${claim.branchName} Branch; contact the branch to schedule.` : `Approved & verified for pickup at ${claim.branchName} Branch Pharmacy`)
      : "Rejected by Staff — Points automatically refunded";
    await client.query(
      "UPDATE redemption_claims SET status = $2, data = $3::jsonb, updated_at = now() WHERE claim_code = $1",
      [row.claim_code, decision, JSON.stringify(claim)]
    );
    if (row.user_id) {
      await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [row.user_id]);
      let refundedPoints;
      if (decision === "Rejected") {
        const refund = await client.query("UPDATE users SET points = points + $2 WHERE id = $1 RETURNING points", [row.user_id, claim.pointsCost]);
        refundedPoints = refund.rows[0].points;
        if (claim.medicineId) await client.query("UPDATE medicines SET stock = stock + 1 WHERE id = $1", [claim.medicineId]);
      }
      const state = await loadUserState(client, row.user_id);
      if (refundedPoints !== undefined) state.points = refundedPoints;
      state.transactions = (state.transactions || []).map(transaction =>
        transaction.ref === row.claim_code ? { ...transaction, status: decision } : transaction
      );
      await storeUserState(client, row.user_id, state);
    }
    await client.query("UPDATE transactions SET status = $2, data = jsonb_set(data, '{status}', to_jsonb($2::text), true) WHERE reference = $1", [row.claim_code, decision]);
    await client.query(`
      INSERT INTO notifications (id, recipient_user_id, audience, title, message)
      VALUES ($1, $2, 'Patients', $3, $4)
    `, [
      `claim-${row.claim_code}`,
      row.user_id,
      `Reward Claim ${decision} (${row.claim_code})`,
      decision === "Approved"
        ? `Your request for ${claim.itemName} was approved. Contact ${claim.branchName} Branch and present ${row.claim_code}.`
        : `Your claim for ${claim.itemName} was declined. ${claim.pointsCost} points have been refunded.`
    ]);
    await client.query("COMMIT");
    if (access.restricted) {
      const { patientEmail, ...staffClaim } = claim;
      return res.json({ claim: staffClaim });
    }
    res.json({ claim });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});

router.get("/analytics", requireRole("admin"), async (req, res) => {
  const branchId = String(req.query.branchId || "");
  const period = String(req.query.period || "total");
  if (!branchIds.has(branchId) || !periods.has(period)) {
    return res.status(400).json({ error: "Select a valid branch and reporting period." });
  }
  const access = await branchAccess(pool, req.session.user, branchId);
  if (access.error) return res.status(access.status).json({ error: access.error });
  const now = new Date();
  const start = new Date(now);
  if (period === "daily") start.setHours(0, 0, 0, 0);
  if (period === "weekly") {
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  }
  if (period === "monthly") {
    start.setHours(0, 0, 0, 0);
    start.setDate(1);
  }
  const periodStart = period === "total" ? null : start.toISOString();
  const interval = period === "daily" ? "hour" : period === "weekly" ? "day" : period === "monthly" ? "week" : "month";
  const [patientCount, newPatientCount, subscriptionEvents, referrals, renewals, sales, salePoints, categorySubscriptions, packageSubscriptions, renewalPoints] = await Promise.all([
    pool.query("SELECT count(*)::int AS count FROM users WHERE role = 'user' AND branch_id = $1", [branchId]),
    pool.query("SELECT count(*)::int AS count FROM users WHERE role = 'user' AND branch_id = $1 AND joined_at <= now() AND ($2::timestamptz IS NULL OR joined_at >= $2)", [branchId, periodStart]),
    pool.query("SELECT count(*)::int AS count FROM subscriptions WHERE branch_id = $1 AND started_at <= now() AND ($2::timestamptz IS NULL OR started_at >= $2)", [branchId, periodStart]),
    pool.query(`
      SELECT count(*)::int AS count FROM referrals r JOIN users u ON u.id = r.referrer_user_id
      WHERE u.branch_id = $1 AND r.created_at <= now() AND ($2::timestamptz IS NULL OR r.created_at >= $2)
    `, [branchId, periodStart]),
    pool.query(`
      SELECT count(*)::int AS count, COALESCE(sum(amount), 0)::float AS revenue
      FROM renewals WHERE branch_id = $1 AND renewed_at <= now() AND ($2::timestamptz IS NULL OR renewed_at >= $2)
    `, [branchId, periodStart]),
    pool.query(`
      SELECT COALESCE(sum(amount), 0)::float AS gross, count(*)::int AS transactions,
        COALESCE(sum(amount) FILTER (WHERE package_id IS NOT NULL), 0)::float AS subscription_sales,
        COALESCE(sum(amount) FILTER (WHERE package_id IS NULL), 0)::float AS other_sales
      FROM transactions
      WHERE branch_id = $1 AND status IN ('Paid', 'Paid & Active')
        AND created_at <= now() AND ($2::timestamptz IS NULL OR created_at >= $2)
    `, [branchId, periodStart]),
    pool.query(`
      SELECT date_trunc($3, created_at) AS interval_start, sum(amount)::float AS revenue,
        count(*)::int AS transactions
      FROM transactions
      WHERE branch_id = $1 AND status IN ('Paid', 'Paid & Active')
        AND created_at <= now() AND ($2::timestamptz IS NULL OR created_at >= $2)
      GROUP BY interval_start ORDER BY interval_start DESC LIMIT 12
    `, [branchId, periodStart, interval]),
    pool.query(`
      SELECT p.category, count(*)::int AS count
      FROM subscriptions s JOIN packages p ON p.id = s.package_id
      WHERE s.branch_id = $1 AND s.started_at <= now() AND ($2::timestamptz IS NULL OR s.started_at >= $2)
      GROUP BY p.category ORDER BY p.category
    `, [branchId, periodStart]),
    pool.query(`
      SELECT p.id AS "packageId", count(*)::int AS count, COALESCE(sum(s.amount), 0)::float AS revenue
      FROM subscriptions s JOIN packages p ON p.id = s.package_id
      WHERE s.branch_id = $1 AND s.started_at <= now() AND ($2::timestamptz IS NULL OR s.started_at >= $2)
      GROUP BY p.id
    `, [branchId, periodStart]),
    pool.query(`
      SELECT date_trunc($3, renewed_at) AS interval_start, count(*)::int AS count,
        COALESCE(sum(amount), 0)::float AS revenue
      FROM renewals WHERE branch_id = $1 AND renewed_at <= now()
        AND ($2::timestamptz IS NULL OR renewed_at >= $2)
      GROUP BY interval_start ORDER BY interval_start DESC
      LIMIT 12
    `, [branchId, periodStart, interval])
  ]);
  const labelForInterval = value => {
    const date = new Date(value);
    if (period === "daily") return date.toLocaleTimeString("en-US", { hour: "numeric" });
    if (period === "weekly") return date.toLocaleDateString("en-US", { weekday: "short" });
    if (period === "monthly") return `Week ${Math.ceil(date.getDate() / 7)}`;
    return date.toISOString().slice(0, 7);
  };
  res.json({
    branchId,
    period,
    patients: patientCount.rows[0].count,
    newPatients: newPatientCount.rows[0].count,
    subscriptionEvents: subscriptionEvents.rows[0].count,
    referrals: referrals.rows[0].count,
    renewals: renewals.rows[0].count,
    renewalRevenue: renewals.rows[0].revenue,
    grossSales: sales.rows[0].gross,
    subscriptionSales: sales.rows[0].subscription_sales,
    otherSales: sales.rows[0].other_sales,
    transactions: sales.rows[0].transactions,
    categories: categorySubscriptions.rows,
    packages: packageSubscriptions.rows,
    points: salePoints.rows.reverse().map(row => ({
      label: labelForInterval(row.interval_start),
      val: row.revenue,
      tx: row.transactions
    })),
    renewalPoints: renewalPoints.rows.reverse().map(row => ({
      label: labelForInterval(row.interval_start),
      count: row.count,
      amount: row.revenue
    }))
  });
});

export default router;
