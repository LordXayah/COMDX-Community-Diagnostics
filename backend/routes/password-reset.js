import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHmac, randomInt } from "node:crypto";
import { mobileNumber } from "../services/notifier.js";
import { withinLimit as consumeLimit } from "../services/rate-limit.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invalidCode = "That code is wrong or has expired. Request a new one.";
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export function passwordResetRoutes({ pool, email: sendEmail, sms: sendSms, secret }) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  const withinLimit = (kind, value, maximum, minutes) => consumeLimit(pool, secret, kind, value, maximum, minutes);
  // A 6-digit code is short, so it is stored as a keyed hash that cannot be guessed from the database alone.
  const hashCode = (address, code) => createHmac("sha256", secret).update(`reset:${address}:${code}`).digest("hex");
  const readEmail = body => typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const unavailable = "Password reset is not configured. Contact the clinic.";

  router.get("/reset-methods", (_req, res) => res.json({ email: Boolean(sendEmail), sms: Boolean(sendSms) }));

  router.post("/forgot-password", async (req, res) => {
    if (!sendEmail && !sendSms) return res.status(503).json({ error: unavailable });
    const address = readEmail(req.body);
    const method = req.body?.method === "sms" ? "sms" : "email";
    if (!(method === "sms" ? sendSms : sendEmail)) {
      return res.status(503).json({ error: method === "sms" ? "Text message codes are not available yet. Choose email." : "Email codes are not available yet. Choose text message." });
    }
    if (address.length > 254 || !emailPattern.test(address)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    await pool.query("DELETE FROM password_reset_limits WHERE expires_at < now()");
    if (!await withinLimit("request-ip", req.ip, 10, 15) ||
        !await withinLimit("request-email", address, 5, 15)) {
      return res.status(429).json({ error: "Too many code requests. Please try again later." });
    }
    await pool.query("DELETE FROM password_reset_tokens WHERE expires_at < now()");
    // Answer the same way whether or not the account exists, and do not wait for the provider.
    res.status(202).json({
      message: method === "sms"
        ? "If an account exists with a mobile number for this email, a 6-digit code has been texted to it."
        : "If an account exists for this address, a 6-digit code has been emailed to it."
    });
    deliverCode(address, method).catch(() => console.error("Password reset code delivery failed."));
  });

  async function deliverCode(address, method) {
    const found = await pool.query("SELECT id, phone FROM users WHERE lower(email) = $1", [address]);
    const user = found.rows[0];
    const number = method === "sms" ? mobileNumber(user?.phone) : null;
    if (!user || (method === "sms" && !number)) return;
    const code = String(randomInt(0, 1000000)).padStart(6, "0");
    const hash = hashCode(address, code);
    // Only the newest code works.
    await pool.query("UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [user.id]);
    await pool.query(`
      INSERT INTO password_reset_tokens (token_hash, user_id, email, expires_at)
      VALUES ($1, $2, $3, now() + make_interval(mins => $4))
      ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at, used_at = NULL, attempts = 0
    `, [hash, user.id, address, CODE_MINUTES]);
    const text = `Your COMDX password reset code is ${code}. It expires in ${CODE_MINUTES} minutes. If you did not ask for it, ignore this message.`;
    try {
      if (method === "sms") await sendSms({ to: number, text });
      else await sendEmail({ to: address, subject: "Your COMDX password reset code", text });
    } catch (error) {
      await pool.query("DELETE FROM password_reset_tokens WHERE token_hash = $1", [hash]);
      throw error;
    }
  }

  router.post("/reset-password", async (req, res) => {
    if (!sendEmail && !sendSms) return res.status(503).json({ error: unavailable });
    const address = readEmail(req.body);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!emailPattern.test(address) || !/^\d{6}$/.test(code)) return res.status(400).json({ error: invalidCode });
    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({ error: "Choose a password with at least 8 characters and at most 72 UTF-8 bytes." });
    }
    await pool.query("DELETE FROM password_reset_limits WHERE expires_at < now()");
    if (!await withinLimit("confirm-ip", req.ip, 20, 15) || !await withinLimit("confirm-email", address, 10, 15)) {
      return res.status(429).json({ error: "Too many reset attempts. Please try again later." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const user = await client.query("SELECT id FROM users WHERE lower(email) = $1 FOR UPDATE", [address]);
      const userId = user.rows[0]?.id || null;
      const current = await client.query(`
        SELECT token_hash, attempts FROM password_reset_tokens
        WHERE user_id = $1 AND email = $2 AND used_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE
      `, [userId, address]);
      const token = current.rows[0];
      if (!token || token.attempts >= MAX_ATTEMPTS || token.token_hash !== hashCode(address, code)) {
        if (token) await client.query("UPDATE password_reset_tokens SET attempts = attempts + 1 WHERE token_hash = $1", [token.token_hash]);
        await client.query("COMMIT");
        return res.status(400).json({ error: invalidCode });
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
