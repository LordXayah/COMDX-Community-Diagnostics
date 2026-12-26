import { TIME_ZONE } from "./time.js";

export const REMINDER_DAYS = 7;

// Tells each member once, in the app and by email, that their pass ends within a week.
export async function sendExpiryReminders(db, sendEmail) {
  const { rows } = await db.query(`
    WITH due AS (
      UPDATE users SET expiry_reminder_for = subscription_expires_at
      WHERE role = 'user' AND is_subscribed
        AND subscription_expires_at > now() AND subscription_expires_at <= now() + make_interval(days => $1)
        AND expiry_reminder_for IS DISTINCT FROM subscription_expires_at
      RETURNING id, name, email, subscription_expires_at
    ), noted AS (
      INSERT INTO notifications (id, recipient_user_id, audience, title, message)
      SELECT 'expiry-' || id || '-' || extract(epoch FROM subscription_expires_at)::bigint, id, 'Patients',
        'Your Health Care Pass is about to expire',
        'Your pass ends on ' || to_char(subscription_expires_at AT TIME ZONE $2, 'FMMonth FMDD, YYYY')
          || '. Redeem your CD points before then, because unredeemed points are forfeited when it expires.'
      FROM due ON CONFLICT (id) DO NOTHING
    )
    SELECT name, email, subscription_expires_at AS "expiresAt" FROM due
  `, [REMINDER_DAYS, TIME_ZONE]);
  if (!sendEmail) return;
  // Not awaited: a slow mail provider must not hold up the page that triggered the check.
  for (const member of rows) {
    const date = new Date(member.expiresAt).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: TIME_ZONE });
    void sendEmail({
      to: member.email,
      subject: "Your COMDX Health Care Pass is about to expire",
      text: `Hello ${member.name},\n\nYour COMDX Health Care Pass ends on ${date}. Redeem your CD points before then, because unredeemed points are forfeited when it expires.`
    }).catch(() => console.error("Expiry reminder email delivery failed."));
  }
}
