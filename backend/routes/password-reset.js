import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { withinLimit as consumeLimit } from "../services/rate-limit.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tokenPattern = /^[a-f0-9]{64}$/;
const invalidLink = "This reset link is invalid or expired. Request a new one.";
const accepted = "If an account exists for this address, a reset link has been sent.";

export function passwordResetRoutes({ pool, mailer, secret }) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  const withinLimit = (kind, value, maximum, minutes) => consumeLimit(pool, secret, kind, value, maximum, minutes);

  router.post("/forgot-password", async (req, res) => {
    if (!mailer) return res.status(503).json({ error: "Password reset is not configured. Contact the clinic." });
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (email.length > 254 || !emailPattern.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    await pool.query("DELETE FROM password_reset_limits WHERE expires_at < now()");
    if (!await withinLimit("request-ip", req.ip, 10, 15) ||
        !await withinLimit("request-email", email, 5, 15)) {
      return res.status(429).json({ error: "Too many reset requests. Please try again later." });
    }
    await pool.query("DELETE FROM password_reset_tokens WHERE expires_at < now()");
    // Answer the same way whether or not the account exists, and do not wait for the mail server.
    res.status(202).json({ message: accepted });
    deliverResetLink(email).catch(() => console.error("Password reset email delivery failed."));
  });

  async function deliverResetLink(email) {
    const token = randomBytes(32).toString("hex");
    const hash = createHash("sha256").update(token).digest("hex");
    const created = await pool.query(`
      INSERT INTO password_reset_tokens (token_hash, user_id, email, expires_at)
      SELECT $1, id, $2, now() + interval '15 minutes' FROM users WHERE lower(email) = $2
      RETURNING token_hash
    `, [hash, email]);
    if (!created.rowCount) return;
    try {
      await mailer.sendReset(email, token);
    } catch (error) {
      await pool.query("DELETE FROM password_reset_tokens WHERE token_hash = $1", [hash]);
      throw error;
    }
  }

  router.post("/reset-password", async (req, res) => {
    if (!mailer) return res.status(503).json({ error: "Password reset is not configured. Contact the clinic." });
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!tokenPattern.test(token)) return res.status(400).json({ error: invalidLink });
    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ error: "Choose a password with at least 8 characters and at most 72 UTF-8 bytes." });
    }
    await pool.query("DELETE FROM password_reset_limits WHERE expires_at < now()");
    if (!await withinLimit("confirm-ip", req.ip, 20, 15)) {
      return res.status(429).json({ error: "Too many reset attempts. Please try again later." });
    }

    const hash = createHash("sha256").update(token).digest("hex");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const lookup = await client.query(`
        SELECT user_id FROM password_reset_tokens
        WHERE token_hash = $1 AND user_id IS NOT NULL AND used_at IS NULL AND expires_at > clock_timestamp()
      `, [hash]);
      if (!lookup.rows.length) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: invalidLink });
      }
      const userId = lookup.rows[0].user_id;
      const user = await client.query("SELECT id, lower(email) AS email FROM users WHERE id = $1 FOR UPDATE", [userId]);
      const locked = await client.query(`
        SELECT user_id FROM password_reset_tokens
        WHERE token_hash = $1 AND user_id = $2 AND email = $3 AND used_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE
      `, [hash, userId, user.rows[0]?.email || null]);
      if (!user.rows.length || !locked.rows.length) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: invalidLink });
      }
      const passwordHash = await bcrypt.hash(password, 12);
      await client.query("UPDATE users SET password_hash = $1, auth_version = auth_version + 1, updated_at = now() WHERE id = $2", [passwordHash, userId]);
      await client.query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [userId]);
      await client.query("DELETE FROM user_sessions WHERE sess->'user'->>'id' = $1", [userId]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    res.json({ message: "Password updated. Sign in with your new password." });
  });

  return router;
}
