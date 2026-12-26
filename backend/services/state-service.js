import { setActor } from "./http.js";
import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { httpError } from "./http.js";
import { parseUpload } from "./uploads.js";
import { branchIds as allowedBranches, emailPattern, isPlainText } from "./validation.js";

import { forfeitExpiredPoints } from "./points.js";
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateAdminSnapshot(snapshot) {
  if (!isRecord(snapshot)) throw httpError(400, "Invalid admin state.");
  for (const key of ["managedUsers", "renewalHistory", "packages", "medicines", "announcements", "directNotifications", "broadcastNotifications"]) {
    if (!Array.isArray(snapshot[key])) throw httpError(400, `Admin state field '${key}' must be an array.`);
    if (snapshot[key].length > 20_000) throw httpError(400, `Admin state field '${key}' is too large.`);
  }
  if (!isRecord(snapshot.branchServices) || !Array.isArray(snapshot.redemptionQueue)) {
    throw httpError(400, "Admin state is missing branch services or pharmacy queue data.");
  }
  return snapshot;
}

async function findUserIdByEmail(client, email) {
  const result = await client.query("SELECT id FROM users WHERE lower(email) = lower($1)", [email]);
  return result.rows[0]?.id || null;
}

async function syncPackages(client, packages) {
  for (const item of packages) {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string") continue;
    await client.query(`
      INSERT INTO packages (
        id, name, category, badge, badge_color, regular_price,
        subscriber_discount_pct, billing, subscribers_count, description,
        inclusions, highlight, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, now())
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name, category = EXCLUDED.category, badge = EXCLUDED.badge,
        badge_color = EXCLUDED.badge_color, regular_price = EXCLUDED.regular_price,
        subscriber_discount_pct = EXCLUDED.subscriber_discount_pct, billing = EXCLUDED.billing,
        description = EXCLUDED.description,
        inclusions = EXCLUDED.inclusions, highlight = EXCLUDED.highlight, updated_at = now()
    `, [
      item.id.slice(0, 80),
      item.name.slice(0, 160),
      String(item.category || "general").slice(0, 80),
      String(item.badge || "").slice(0, 100),
      String(item.badgeColor || "").slice(0, 100),
      Math.max(0, Number(item.regularPrice) || 0),
      Math.min(100, Math.max(0, Number(item.subscriberDiscountPct) || 0)),
      String(item.billing || "").slice(0, 40),
      Math.max(0, Number(item.subscribersCount) || 0),
      String(item.description || "").slice(0, 2000),
      JSON.stringify(Array.isArray(item.inclusions) ? item.inclusions : []),
      Boolean(item.highlight)
    ]);
  }
}

async function syncBranchCatalog(client, snapshot) {
  await client.query("DELETE FROM branch_packages");
  await client.query("DELETE FROM services");

  for (const [branchId, services] of Object.entries(snapshot.branchServices)) {
    if (!allowedBranches.has(branchId) || !Array.isArray(services)) continue;
    for (const item of services) {
      if (!item || typeof item.id !== "string" || typeof item.name !== "string") continue;
      await client.query(`
        INSERT INTO services (id, branch_id, name, description, details, price, icon)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (id) DO UPDATE SET branch_id = EXCLUDED.branch_id, name = EXCLUDED.name,
          description = EXCLUDED.description, details = EXCLUDED.details, price = EXCLUDED.price,
          icon = EXCLUDED.icon, active = true, updated_at = now()
      `, [
        item.id.slice(0, 100), branchId, item.name.slice(0, 160),
        String(item.description || "").slice(0, 2000), String(item.details || "").slice(0, 500),
        Math.max(0, Number(item.price) || 0), String(item.icon || "stethoscope").slice(0, 80)
      ]);
    }
  }

  // The website lists packages by branch; a snapshot the server built itself lists branches by package.
  const assignments = snapshot.packageBranches || {};
  for (const item of snapshot.packages) {
    const assigned = Array.isArray(assignments[item.id])
      ? assignments[item.id]
      : Object.keys(assignments).filter(branchId => Array.isArray(assignments[branchId]) && assignments[branchId].includes(item.id));
    for (const branchId of assigned) {
      if (allowedBranches.has(branchId)) {
        await client.query(
          "INSERT INTO branch_packages (branch_id, package_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
          [branchId, item.id]
        );
      }
    }
  }

}

async function syncNotifications(client, actorUserId, directNotifications, broadcastNotifications) {
  await client.query("DELETE FROM notifications WHERE created_by_user_id = $1", [actorUserId]);
  for (const notification of [...directNotifications, ...broadcastNotifications]) {
    if (!notification || typeof notification.id !== "string" || !notification.title || !notification.message) continue;
    const recipientId = notification.recipientEmail
      ? await findUserIdByEmail(client, notification.recipientEmail)
      : null;
    const createdAt = new Date(notification.createdAt || Date.now());
    await client.query(`
      INSERT INTO notifications (
        id, created_by_user_id, recipient_user_id, audience, title, message, attachment, read_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
      ON CONFLICT (id) DO UPDATE SET recipient_user_id = EXCLUDED.recipient_user_id,
        audience = EXCLUDED.audience, title = EXCLUDED.title, message = EXCLUDED.message,
        attachment = EXCLUDED.attachment, created_at = EXCLUDED.created_at
    `, [
      notification.id.slice(0, 100), actorUserId, recipientId, notification.audience || "All Users",
      String(notification.title).slice(0, 200), String(notification.message).slice(0, 5000),
      notification.attachment ? JSON.stringify(notification.attachment) : null,
      null,
      Number.isNaN(createdAt.getTime()) ? new Date() : createdAt
    ]);
  }
}

// Moves uploaded files into their own table so the snapshot does not grow with every save.
async function storeAttachments(client, actorUserId, snapshot) {
  const items = [...snapshot.announcements, ...snapshot.directNotifications, ...snapshot.broadcastNotifications];
  for (const item of items) {
    const attachment = item?.attachment;
    if (typeof attachment?.dataUrl !== "string") continue;
    const file = parseUpload(attachment, { types: null, maxBytes: 1024 * 1024, label: "Attachment" });
    const id = createHash("sha256").update(file.name).update(file.data).digest("hex");
    await client.query(
      "INSERT INTO attachments (id, name, mime, data, created_by_user_id) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING",
      [id, file.name, file.mime, file.data, actorUserId]
    );
    item.attachment = { name: file.name, type: file.mime, size: file.data.length, url: `/api/attachments/${id}` };
  }
}

export async function saveAdminSnapshot(actorUserId, rawSnapshot, version) {
  const snapshot = validateAdminSnapshot(rawSnapshot);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('comdx-admin-snapshot'))");
    const current = await client.query("SELECT updated_at::text AS version FROM state_snapshots WHERE snapshot_key = 'admin'");
    if (current.rows[0] && current.rows[0].version !== version) {
      throw httpError(409, "Another admin saved changes. Reload the page, then make your change again.");
    }
    await setActor(client, actorUserId);
    await storeAttachments(client, actorUserId, snapshot);
    await syncPackages(client, snapshot.packages);
    await syncBranchCatalog(client, snapshot);
    await syncNotifications(client, actorUserId, snapshot.directNotifications, snapshot.broadcastNotifications);

    const publicState = {
      packages: snapshot.packages,
      medicines: snapshot.medicines,
      branchServices: snapshot.branchServices,
      packageBranches: snapshot.packageBranches || {},
      announcements: snapshot.announcements,
      broadcastNotifications: snapshot.broadcastNotifications,
      notifications: snapshot.notifications || []
    };
    const saved = await client.query(`
      INSERT INTO state_snapshots (snapshot_key, data)
      VALUES ('admin', $1::jsonb)
      ON CONFLICT (snapshot_key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
      RETURNING updated_at::text AS version
    `, [JSON.stringify(snapshot)]);
    await client.query(`
      INSERT INTO state_snapshots (snapshot_key, data)
      VALUES ('public', $1::jsonb)
      ON CONFLICT (snapshot_key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
    `, [JSON.stringify(publicState)]);
    await client.query(`
      INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, details)
      VALUES ($1, $2, 'state.snapshot.updated', 'admin_state', $3::jsonb)
    `, [randomUUID(), actorUserId, JSON.stringify({ users: snapshot.managedUsers.length })]);
    await client.query("COMMIT");
    return saved.rows[0].version;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function savePatientProfile(userId, body) {
  const profile = body?.user;
  if (!isRecord(profile)) throw httpError(400, "Patient profile is required.");
  const name = String(profile.name || "").trim();
  const username = String(profile.username || "").trim();
  const email = String(profile.email || "").trim().toLowerCase();
  const age = profile.age === null || profile.age === "" ? null : Number(profile.age);
  const phone = String(profile.phone || "").trim();
  const preferredLanguage = String(profile.preferredLanguage || "en");
  if (!name || name.length > 160 || !username || username.length > 80 || !emailPattern.test(email) ||
      !isPlainText(name) || !isPlainText(username) || !isPlainText(phone)) {
    throw httpError(400, "Enter a valid name, username, and email address.");
  }
  if (age !== null && (!Number.isInteger(age) || age < 0 || age > 125)) {
    throw httpError(400, "Age must be a whole number between 0 and 125.");
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const currentUser = await client.query("SELECT email, password_hash FROM users WHERE id = $1 AND role = 'user' FOR UPDATE", [userId]);
    const emailChanged = Boolean(currentUser.rows[0]) && currentUser.rows[0].email.toLowerCase() !== email;
    if (currentUser.rows[0] && !await bcrypt.compare(String(profile.currentPassword || ""), currentUser.rows[0].password_hash)) {
      throw httpError(403, "Enter your correct current password to save changes to your profile.");
    }
    const healthProfile = isRecord(profile.healthProfile)
      ? Object.fromEntries(["bloodType", "allergies", "lastBP", "bmi"]
          .filter(key => typeof profile.healthProfile[key] === "string")
          .map(key => [key, profile.healthProfile[key].slice(0, 100)]))
      : null;
    const existing = await client.query("SELECT state FROM user_state WHERE user_id = $1 FOR UPDATE", [userId]);
    const previousState = existing.rows[0]?.state || {};
    const safeState = {
      ...previousState,
      healthProfile: healthProfile || previousState.healthProfile || {},
      preferredLanguage: preferredLanguage.slice(0, 16)
    };
    await client.query(`
      UPDATE users SET name = $2, username = $3, email = $4, age = $5, phone = $6,
        preferred_language = $7, updated_at = now()
      WHERE id = $1 AND role = 'user'
    `, [userId, name, username, email, age, phone.slice(0, 40), preferredLanguage.slice(0, 16)]);
    if (emailChanged) {
      await client.query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [userId]);
    }
    await client.query(`
      INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)
      ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()
    `, [userId, JSON.stringify(safeState)]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Decides on the server who may receive each announcement; the browser is never sent the rest.
export function visibleToViewer(items, viewer) {
  if (!Array.isArray(items)) return [];
  if (viewer?.role === "admin") return items;
  const audiences = new Set(["All Users"]);
  if (viewer?.role === "staff") audiences.add("Clinic Staff");
  if (viewer?.role === "user") {
    audiences.add("Patients");
    if (viewer.isSubscribed) audiences.add("Subscribers");
  }
  return items.filter(item => audiences.has(item?.audience || "All Users"));
}

function publicStateFor(state, viewer) {
  if (!state) return null;
  return {
    ...state,
    announcements: visibleToViewer(state.announcements, viewer),
    broadcastNotifications: visibleToViewer(state.broadcastNotifications, viewer),
    notifications: []
  };
}

export async function getBootstrap(sessionUser) {
  await forfeitExpiredPoints(pool);
  const publicResult = await pool.query("SELECT data FROM state_snapshots WHERE snapshot_key = 'public'");
  const publicState = publicResult.rows[0]?.data || null;
  const [branchesResult, packagesResult, servicesResult, medicinesResult] = await Promise.all([
    pool.query("SELECT id, name, address, hours FROM branches ORDER BY name"),
    pool.query(`
      SELECT p.*,
        (SELECT count(*)::int FROM users u
          WHERE u.package_id = p.id AND u.is_subscribed = true AND u.subscription_expires_at > now()) AS current_subscribers_count,
        COALESCE(array_agg(bp.branch_id) FILTER (WHERE bp.branch_id IS NOT NULL), '{}') AS branch_ids
      FROM packages p LEFT JOIN branch_packages bp ON bp.package_id = p.id
      GROUP BY p.id ORDER BY p.name
    `),
    pool.query("SELECT id, branch_id, name, description, details, price, icon FROM services WHERE active = true ORDER BY name"),
    pool.query(`
      SELECT m.*, COALESCE(array_agg(bm.branch_id) FILTER (WHERE bm.branch_id IS NOT NULL), '{}') AS branch_ids
      FROM medicines m LEFT JOIN branch_medicines bm ON bm.medicine_id = m.id
      GROUP BY m.id ORDER BY m.name
    `)
  ]);
  const catalog = {
    branches: branchesResult.rows,
    packages: packagesResult.rows.map(item => ({
      id: item.id, name: item.name, category: item.category, badge: item.badge,
      badgeColor: item.badge_color, regularPrice: Number(item.regular_price),
      subscriberDiscountPct: item.subscriber_discount_pct, billing: item.billing,
      subscribersCount: item.current_subscribers_count, description: item.description,
      inclusions: item.inclusions, highlight: item.highlight, branchIds: item.branch_ids
    })),
    services: servicesResult.rows.map(item => ({
      id: item.id, branchId: item.branch_id, name: item.name, description: item.description,
      details: item.details, price: Number(item.price), icon: item.icon
    })),
    medicines: medicinesResult.rows.map(item => ({
      id: item.id, name: item.name, category: item.category, pointsCost: item.points_cost,
      stock: item.stock, exclusivity: item.exclusivity, icon: item.icon, branchIds: item.branch_ids
    }))
  };
  const response = { publicState: publicStateFor(publicState, null), catalog, sessionUser: null, userState: null, adminState: null };
  if (!sessionUser) return response;

  const userResult = await pool.query(`
    SELECT id, email, username, name, age, phone, role, admin_level AS "adminLevel",
      branch_id AS "branchId",
      preferred_language AS "preferredLanguage", referral_code AS "referralCode",
      (is_subscribed AND subscription_expires_at > now()) AS "isSubscribed",
      package_id AS "packageId", package_name AS "packageName",
      first_subscribed_at AS "firstSubscribedAt",
      first_subscription_branch_id AS "firstSubscriptionBranchId",
      subscription_expires_at AS "subscriptionExpiresAt", renewal_count AS "renewalCount",
      points, status, health_profile AS "healthProfile", joined_at AS "joinedAt",
      referred_by_user_id AS "referredByUserId"
    FROM users WHERE id = $1
  `, [sessionUser.id]);
  if (!userResult.rows.length) return response;
  response.sessionUser = userResult.rows[0];
  response.publicState = publicStateFor(publicState, response.sessionUser);
  const stateResult = await pool.query("SELECT state FROM user_state WHERE user_id = $1", [sessionUser.id]);
  const storedState = stateResult.rows[0]?.state || {};
  response.readNotificationIds = Array.isArray(storedState.readNotificationIds) ? storedState.readNotificationIds : [];
  if (sessionUser.role === "user") {
    response.userState = storedState;
    const userReferrals = await pool.query(
      "SELECT referred_name AS name, created_at AS date FROM referrals WHERE referrer_user_id = $1 ORDER BY created_at",
      [sessionUser.id]
    );
    response.userState.referrals = userReferrals.rows;
    const claimsResult = await pool.query("SELECT data FROM redemption_claims WHERE user_id = $1 ORDER BY created_at DESC", [sessionUser.id]);
    response.redemptionQueue = claimsResult.rows.map(row => row.data);
    const adminResult = await pool.query("SELECT data FROM state_snapshots WHERE snapshot_key = 'admin'");
    const adminState = adminResult.rows[0]?.data;
    const email = response.sessionUser.email.toLowerCase();
    response.directNotifications = (adminState?.directNotifications || []).filter(notification =>
      notification.recipientEmail?.toLowerCase() === email
    );
    const readIds = new Set(response.userState.readNotificationIds || []);
    response.directNotifications = response.directNotifications.map(notification => ({
      ...notification, read: readIds.has(notification.id)
    }));
    if (response.publicState?.broadcastNotifications) {
      response.broadcastNotifications = response.publicState.broadcastNotifications.map(notification => ({
        ...notification, read: readIds.has(notification.id)
      }));
    }
    response.notifications = await pool.query(`
      SELECT id, title, message, audience, attachment, read_at AS "readAt", created_at AS "createdAt"
      FROM notifications
      WHERE created_by_user_id IS NULL
        AND (recipient_user_id = $1 OR (recipient_user_id IS NULL AND audience = 'All Users'))
      ORDER BY created_at DESC LIMIT 200
    `, [sessionUser.id]).then(result => result.rows);
  }
  if (sessionUser.role === "admin") {
    const secondaryBranch = response.sessionUser.adminLevel === "secondary"
      ? response.sessionUser.branchId
      : null;
    const stateResult = await pool.query("SELECT data, updated_at::text AS version FROM state_snapshots WHERE snapshot_key = 'admin'");
    response.adminState = stateResult.rows[0]?.data || {
      managedUsers: [],
      renewalHistory: [],
      packages: catalog.packages,
      medicines: catalog.medicines,
      branchServices: Object.fromEntries(branchesResult.rows.map(branch => [
        branch.id,
        catalog.services.filter(service => service.branchId === branch.id)
      ])),
      packageBranches: Object.fromEntries(catalog.packages.map(pkg => [pkg.id, pkg.branchIds])),
      announcements: publicState?.announcements || [],
      directNotifications: [],
      broadcastNotifications: publicState?.broadcastNotifications || [],
      redemptionQueue: [],
      notifications: []
    };
    response.adminState.version = stateResult.rows[0]?.version || null;
    {
      const usersResult = await pool.query(`
        SELECT id, email, username, name, age, phone, role, admin_level AS "adminLevel",
          branch_id AS "branchId",
          referral_code AS "referralCode",
          (is_subscribed AND subscription_expires_at > now()) AS "isSubscribed",
          package_id AS "packageId", package_name AS "packageName",
          first_subscribed_at AS "firstSubscribedAt",
          first_subscription_branch_id AS "firstSubscriptionBranchId",
          subscription_expires_at AS "subscriptionExpiresAt",
          renewal_count AS "renewalCount", points, status, joined_at AS "joinedAt"
        FROM users
        WHERE ($1::text IS NULL OR branch_id = $1 OR (role = 'admin' AND id = $2))
        ORDER BY joined_at DESC
      `, [secondaryBranch, sessionUser.id]);
      const referralsResult = await pool.query(`
        SELECT referrer.email, r.referred_name AS name, r.created_at AS date
        FROM referrals r JOIN users referrer ON referrer.id = r.referrer_user_id
        ORDER BY r.created_at DESC
      `);
      const referralsByEmail = new Map();
      for (const referral of referralsResult.rows) {
        const key = referral.email.toLowerCase();
        const items = referralsByEmail.get(key) || [];
        items.push({ name: referral.name, date: referral.date });
        referralsByEmail.set(key, items);
      }
      const existing = new Map((response.adminState.managedUsers || []).map(user => [user.email.toLowerCase(), user]));
      response.adminState.managedUsers = usersResult.rows.map(user => ({
        ...(existing.get(user.email.toLowerCase()) || {}),
        ...user,
        referrals: referralsByEmail.get(user.email.toLowerCase()) || []
      }));
      const renewalResult = await pool.query(`
        SELECT r.id, u.id AS "userId", u.name AS "userName", u.email AS "userEmail",
          r.branch_id AS "branchId", r.package_id AS "packageId", p.name AS "packageName",
          r.expired_at AS "expiredAt", r.renewed_at AS "renewedAt", r.amount
        FROM renewals r
        JOIN users u ON u.id = r.user_id
        JOIN packages p ON p.id = r.package_id
        WHERE ($1::text IS NULL OR r.branch_id = $1)
        ORDER BY r.renewed_at DESC
      `, [secondaryBranch]);
      response.adminState.renewalHistory = renewalResult.rows;
      const claimsResult = await pool.query(
        "SELECT data FROM redemption_claims WHERE ($1::text IS NULL OR branch_id = $1) ORDER BY created_at DESC",
        [secondaryBranch]
      );
      response.adminState.redemptionQueue = claimsResult.rows.map(row => row.data);
      if (secondaryBranch) {
        response.adminState.directNotifications = [];
        response.adminState.notifications = [];
      }
    }
  }
  if (sessionUser.role === "staff") {
    const claimsResult = await pool.query("SELECT data FROM redemption_claims WHERE branch_id = $1 ORDER BY created_at DESC", [response.sessionUser.branchId]);
    response.redemptionQueue = claimsResult.rows.map(({ data }) => {
      const { patientEmail, ...claim } = data;
      return claim;
    });
  }
  return response;
}
