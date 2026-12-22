import { createHmac } from "node:crypto";

// Counters live in PostgreSQL so limits survive restarts. Keys are hashed, so no emails or IPs are stored.
export async function withinLimit(pool, secret, kind, value, maximum, minutes) {
  const key = createHmac("sha256", secret).update(`${kind}:${value}`).digest("hex");
  const result = await pool.query(`
    INSERT INTO password_reset_limits (limit_key, attempts, expires_at)
    VALUES ($1, 1, now() + $3 * interval '1 minute')
    ON CONFLICT (limit_key) DO UPDATE SET
      attempts = CASE WHEN password_reset_limits.expires_at <= now() THEN 1 ELSE password_reset_limits.attempts + 1 END,
      expires_at = CASE WHEN password_reset_limits.expires_at <= now() THEN now() + $3 * interval '1 minute' ELSE password_reset_limits.expires_at END
    WHERE password_reset_limits.expires_at <= now() OR password_reset_limits.attempts < $2
    RETURNING attempts
  `, [key, maximum, minutes]);
  return result.rowCount > 0;
}

export function rateLimit(pool, secret, rules) {
  return async (req, res, next) => {
    for (const { kind, value, maximum, minutes } of rules) {
      const subject = value(req);
      if (!subject) continue;
      if (!await withinLimit(pool, secret, kind, subject, maximum, minutes)) {
        return res.status(429).json({ error: "Too many attempts. Please try again later." });
      }
    }
    next();
  };
}
