import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomInt, randomUUID } from "node:crypto";
import { pool } from "../db/pool.js";
import { demoAccounts, demoAuthEnabled } from "../demo-auth.js";
import { branchIds as branches, emailPattern, isAcceptablePassword, isPlainText, passwordRule } from "../services/validation.js";

const router = Router();
// Compared against when no account matches, so response time does not reveal which emails exist.
const unknownUserHash = bcrypt.hashSync(randomUUID(), 12);

function publicUser(record) {
  return {
    id: record.id,
    email: record.email,
    username: record.username,
    name: record.name,
    age: record.age,
    phone: record.phone,
    role: record.role,
    adminLevel: record.admin_level,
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

async function generateReferralCode(client) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = `COMDX-${randomInt(100000000, 1000000000)}`;
    const existing = await client.query("SELECT 1 FROM users WHERE referral_code = $1", [code]);
    if (!existing.rows.length) return code;
  }
  throw new Error("Could not generate a unique referral code.");
}

function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.user = { id: user.id, role: user.role, name: user.name, authVersion: user.auth_version };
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
  const passwordMatches = await bcrypt.compare(password, user?.password_hash || unknownUserHash);
  if (!user || !passwordMatches) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  if (user.status && user.status !== "Active") {
    return res.status(403).json({ error: "This account has been deactivated. Contact a Main Admin." });
  }
  await startSession(req, user);
  res.json({ user: publicUser(user), branchId: user.branch_id });
});

router.post("/demo", async (req, res) => {
  if (!demoAuthEnabled()) return res.status(403).json({ error: "Testing role switching is disabled." });
  const profileType = String(req.body?.profileType || "");
  const email = Object.hasOwn(demoAccounts, profileType) ? demoAccounts[profileType] : null;
  if (!email) return res.status(400).json({ error: "Unknown testing account." });
  const result = await pool.query("SELECT * FROM users WHERE lower(email) = $1", [email]);
  const user = result.rows[0];
  if (!user) return res.status(503).json({ error: "Testing accounts are not seeded. Run npm run db:seed." });
  await startSession(req, user);
  res.json({ user: publicUser(user) });
});

router.post("/register", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const username = String(req.body?.username || email.split("@")[0]).trim();
  const phone = String(req.body?.phone || "").trim();
  const branchId = req.body?.branchId;
  const preferredLanguage = String(req.body?.preferredLanguage || "en").slice(0, 16);
  const referralCode = typeof req.body?.referralCode === "string" ? req.body.referralCode.trim().toUpperCase() : "";

  if (!isAcceptablePassword(password)) return res.status(400).json({ error: passwordRule });
  if (name.length < 2 || name.length > 160 || !isPlainText(name) || !emailPattern.test(email) ||
      username.length < 2 || username.length > 80 || !isPlainText(username) ||
      phone.length < 6 || phone.length > 40 || !isPlainText(phone)) {
    return res.status(400).json({ error: "Enter a valid name, email, phone number, and username." });
  }
  if (req.body?.privacyConsent !== true) {
    return res.status(400).json({ error: "Please give your consent under the Data Privacy Act (RA 10173) to create an account." });
  }
  if (req.body?.guidelinesAccepted !== true) {
    return res.status(400).json({ error: "Please agree to the COMDX guidelines to create an account." });
  }
  if (!branches.has(branchId)) {
    return res.status(400).json({ error: "Select a branch for the patient account." });
  }
  if ((req.body?.referralCode != null && typeof req.body.referralCode !== "string") ||
      (referralCode && !/^COMDX-[A-Z0-9]{1,40}$/.test(referralCode))) {
    return res.status(400).json({ error: "Enter a valid referral code beginning with COMDX-." });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const referrerResult = referralCode
      ? await client.query("SELECT id, referred_by_user_id FROM users WHERE referral_code = $1 AND role = 'user'", [referralCode])
      : { rows: [] };
    const referrer = referrerResult.rows[0];
    if (referralCode && !referrer) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Referral code not found. Check the code or leave it blank." });
    }
    const recipients = referrer ? [referrer.id] : [];
    const lockedRecipients = recipients.length
      ? await client.query(`
          SELECT id, (is_subscribed AND subscription_expires_at > now()) AS eligible
          FROM users WHERE id = ANY($1::uuid[]) AND role = 'user' ORDER BY id FOR UPDATE
        `, [recipients])
      : { rows: [] };
    if (referrer && !lockedRecipients.rows.some(row => row.id === referrer.id)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: "Referral code is no longer available." });
    }
    const id = randomUUID();
    const passwordHash = await bcrypt.hash(password, 12);
    const generatedReferralCode = await generateReferralCode(client);
    const result = await client.query(`
      INSERT INTO users (id, email, username, password_hash, name, phone, role, branch_id, preferred_language, referral_code, referred_by_user_id, points, privacy_consent_at, guidelines_accepted_at, consent_version)
      VALUES ($1, $2, $3, $4, $5, $6, 'user', $7, $8, $9, $10, $11, now(), now(), '2026-12-22')
      RETURNING *
    `, [id, email, username, passwordHash, name, phone, branchId, preferredLanguage, generatedReferralCode, referrer?.id || null, 0]);
    await client.query("INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)", [
      id,
      JSON.stringify({ referrals: [], appointments: [], medicalHistory: [], transactions: [], preferredLanguage })
    ]);
    if (referrer) {
      await client.query(
        "INSERT INTO referrals (id, referrer_user_id, referred_user_id, referred_name) VALUES ($1, $2, $3, $4)",
        [randomUUID(), referrer.id, id, name]
      );
      for (const recipient of lockedRecipients.rows) {
        if (!recipient.eligible) continue;
        const pointsResult = await client.query(
          "UPDATE users SET points = points + $2, updated_at = now() WHERE id = $1 RETURNING points",
          [recipient.id, 600]
        );
        await client.query(`
          INSERT INTO user_state (user_id, state) VALUES ($1, jsonb_build_object('points', $2::integer))
          ON CONFLICT (user_id) DO UPDATE SET
            state = jsonb_set(user_state.state, '{points}', to_jsonb($2::integer), true), updated_at = now()
        `, [recipient.id, pointsResult.rows[0].points]);
      }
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
