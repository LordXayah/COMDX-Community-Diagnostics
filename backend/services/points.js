// All unredeemed CD points are forfeited once a Health Care Pass expires.
export async function forfeitExpiredPoints(db) {
  await db.query(`
    WITH expired AS (
      UPDATE users SET points = 0, updated_at = now()
      WHERE points > 0 AND subscription_expires_at <= now() RETURNING id
    )
    UPDATE user_state SET state = jsonb_set(state, '{points}', '0'::jsonb, true), updated_at = now()
    WHERE user_id IN (SELECT id FROM expired)
  `);
}
