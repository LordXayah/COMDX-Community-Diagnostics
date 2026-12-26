import { Router } from "express";
import { createHmac, randomInt } from "node:crypto";
import { withinLimit as consumeLimit } from "../services/rate-limit.js";
import { clientIp } from "../services/client-ip.js";
import { emailPattern } from "../services/validation.js";

const invalidCode = "That email code is wrong or has expired. Request a new one.";
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

// Sits in front of /register: an account is only created for an email address the patient can read.
// Without email settings there is no way to send a code, so sign-up works without one.
export function signupVerification({ pool, email: sendEmail, secret }) {
  const router = Router();
  const hashCode = (address, code) => createHmac("sha256", secret).update(`signup:${address}:${code}`).digest("hex");
  const readEmail = body => String(body?.email || "").trim().toLowerCase();
  const withinLimit = (kind, value, maximum, minutes) => consumeLimit(pool, secret, kind, value, maximum, minutes);

  router.post("/signup-code", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!sendEmail) return res.json({ required: false });
    const address = readEmail(req.body);
    if (address.length > 254 || !emailPattern.test(address)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (!await withinLimit("signup-ip", clientIp(req), 10, 15) || !await withinLimit("signup-email", address, 5, 15)) {
      return res.status(429).json({ error: "Too many code requests. Please try again later." });
    }
    await pool.query("DELETE FROM signup_email_codes WHERE expires_at < now()");
    const found = await pool.query("SELECT 1 FROM users WHERE lower(email) = $1 AND status IS DISTINCT FROM 'Rejected'", [address]);
    let message;
    if (found.rows.length) {
      // The screen answers the same way, so only the owner of the address learns that it is registered.
      message = {
        subject: "You already have a COMDX account",
        text: "Someone tried to sign up with this email address, but it already has a COMDX account. Sign in, or select Forgot password. If this was not you, ignore this message."
      };
    } else {
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      await pool.query(`
        INSERT INTO signup_email_codes (email, code_hash, expires_at)
        VALUES ($1, $2, now() + make_interval(mins => $3))
        ON CONFLICT (email) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, attempts = 0
      `, [address, hashCode(address, code), CODE_MINUTES]);
      message = {
        subject: "Your COMDX sign-up code",
        text: `Your COMDX sign-up code is ${code}. It expires in ${CODE_MINUTES} minutes. If you did not ask for it, ignore this message.`
      };
    }
    try {
      await sendEmail({ to: address, ...message });
    } catch {
      console.error("Sign-up code delivery failed.");
      return res.status(502).json({ error: "We could not send the code. Please try again in a few minutes." });
    }
    res.status(202).json({ required: true, message: "We emailed a 6-digit code to this address. Enter it to finish signing up." });
  });

  router.post("/register", async (req, res, next) => {
    if (!sendEmail) return next();
    const address = readEmail(req.body);
    const code = String(req.body?.emailCode || "").trim();
    if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: "Enter the 6-digit code we emailed to you." });
    // Count the guess before comparing it, so parallel requests cannot get extra tries.
    const claimed = await pool.query(`
      UPDATE signup_email_codes SET attempts = attempts + 1
      WHERE email = $1 AND attempts < $2 AND expires_at > now()
      RETURNING code_hash
    `, [address, MAX_ATTEMPTS]);
    if (claimed.rows[0]?.code_hash !== hashCode(address, code)) return res.status(400).json({ error: invalidCode });
    // A correct code is not a wrong guess: it stays usable while the rest of the form is corrected.
    await pool.query("UPDATE signup_email_codes SET attempts = attempts - 1 WHERE email = $1", [address]);
    res.on("finish", () => {
      if (res.statusCode >= 300) return;
      pool.query("DELETE FROM signup_email_codes WHERE email = $1", [address])
        .catch(() => console.error("Could not remove a used sign-up code."));
    });
    next();
  });

  return router;
}
