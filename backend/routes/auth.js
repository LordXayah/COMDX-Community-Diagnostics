import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { pool } from "../db/pool.js";

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const demoAccounts = {
  subscriber: "juan.delacruz@comdx.ph",
  unsubscribed: "clarissa.m@comdx.ph",
  staff: "clara.staff@comdx.ph",
  admin: "admin@comdx.ph"
};
const branches = new Set(["baguio", "la-trinidad", "cavite", "la-union", "pampanga"]);

function publicUser(record) {
  return {
    id: record.id,
    email: record.email,
    username: record.username,
    name: record.name,
    age: record.age,
    phone: record.phone,
    role: record.role,
    branchId: record.branch_id,
    preferredLanguage: record.preferred_language,
    referralCode: record.referral_code,
    isSubscribed: record.is_subscribed,
    packageId: record.package_id,
    packageName: record.package_name,
    firstSubscribedAt: record.first_subscribed_at,
    firstSubscriptionBranchId: record.first_subscription_branch_id,
    subscriptionExpiresAt: record.subscription_expires_at,
    renewalCount: record.renewal_count,
    points: record.points,
    status: record.status,
    joinedAt: record.joined_at
  };
}

function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.user = { id: user.id, role: user.role, name: user.name };
      req.session.save(saveError => saveError ? reject(saveError) : resolve());
    });
  });
}

router.post("/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!emailPattern.test(email) || password.length < 1 || password.length > 200) {
    return res.status(400).json({ error: "Enter a valid email and password." });
  }
  const result = await pool.query("SELECT * FROM users WHERE lower(email) = $1", [email]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  await startSession(req, user);
  res.json({ user: publicUser(user) });
});

router.post("/demo", async (req, res) => {
  if (process.env.ENABLE_DEMO_AUTH !== "true") {
    return res.status(403).json({ error: "Demo sign-in is disabled. Use your account credentials." });
  }
  const role = String(req.body?.profileType || "");
  const email = demoAccounts[role];
  if (!email) return res.status(400).json({ error: "Unknown demo account." });
  const result = await pool.query("SELECT * FROM users WHERE lower(email) = $1", [email]);
  const user = result.rows[0];
  if (!user) return res.status(503).json({ error: "Demo accounts are not seeded. Run npm run db:seed." });
  await startSession(req, user);
  res.json({ user: publicUser(user) });
});

router.post("/register", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const username = String(req.body?.username || email.split("@")[0]).trim();
  const branchId = branches.has(req.body?.branchId) ? req.body.branchId : "baguio";
  const preferredLanguage = String(req.body?.preferredLanguage || "en").slice(0, 16);
  const referralCode = String(req.body?.referralCode || "").trim().toUpperCase();

  if (name.length < 2 || name.length > 160 || !emailPattern.test(email) ||
      password.length < 8 || password.length > 200 || username.length < 2 || username.length > 80) {
    return res.status(400).json({ error: "Enter a valid name, email, username, and password (at least 8 characters)." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const referrerResult = referralCode
      ? await client.query("SELECT id, points FROM users WHERE referral_code = $1 AND role = 'user' FOR UPDATE", [referralCode])
      : { rows: [] };
    const referrer = referrerResult.rows[0];
    const id = randomUUID();
    const passwordHash = await bcrypt.hash(password, 12);
    const generatedReferralCode = `COMDX-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
    const result = await client.query(`
      INSERT INTO users (id, email, username, password_hash, name, role, branch_id, preferred_language, referral_code, referred_by_user_id, points)
      VALUES ($1, $2, $3, $4, $5, 'user', $6, $7, $8, $9, $10)
      RETURNING *
    `, [id, email, username, passwordHash, name, branchId, preferredLanguage, generatedReferralCode, referrer?.id || null, referrer ? 100 : 0]);
    await client.query("INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)", [
      id,
      JSON.stringify({ referrals: [], appointments: [], medicalHistory: [], transactions: [], preferredLanguage })
    ]);
    if (referrer) {
      await client.query(
        "INSERT INTO referrals (id, referrer_user_id, referred_user_id, referred_name) VALUES ($1, $2, $3, $4)",
        [randomUUID(), referrer.id, id, name]
      );
      const pointsResult = await client.query(
        "UPDATE users SET points = points + 150 WHERE id = $1 RETURNING points",
        [referrer.id]
      );
      const referrerStateResult = await client.query(
        "SELECT state FROM user_state WHERE user_id = $1 FOR UPDATE",
        [referrer.id]
      );
      const referrerState = referrerStateResult.rows[0]?.state || {};
      referrerState.points = pointsResult.rows[0].points;
      await client.query(
        "INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb) ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()",
        [referrer.id, JSON.stringify(referrerState)]
      );
    }
    await client.query("COMMIT");
    const user = result.rows[0];
    await startSession(req, user);
    res.status(201).json({ user: publicUser(user), referredBy: referrer ? referralCode : null });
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

router.post("/logout", (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie("comdx.sid");
    res.status(204).end();
  });
});

export default router;
