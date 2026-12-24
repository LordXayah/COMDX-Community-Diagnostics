import { randomUUID } from "node:crypto";

// Records the referral and gives the referrer the direct points, once the new patient's account is usable.
export async function creditReferrer(client, referrerId, userId, name) {
  if (!referrerId) return;
  const referrer = await client.query(`
    SELECT id, (is_subscribed AND subscription_expires_at > now()) AS eligible
    FROM users WHERE id = ANY($1::uuid[]) AND role = 'user' ORDER BY id FOR UPDATE
  `, [[referrerId]]);
  if (!referrer.rows[0]) return;
  await client.query(
    "INSERT INTO referrals (id, referrer_user_id, referred_user_id, referred_name) VALUES ($1, $2, $3, $4)",
    [randomUUID(), referrerId, userId, name]
  );
  if (!referrer.rows[0].eligible) return;
  const points = await client.query(
    "UPDATE users SET points = points + $2, updated_at = now() WHERE id = $1 RETURNING points",
    [referrerId, 600]
  );
  await client.query(`
    INSERT INTO user_state (user_id, state) VALUES ($1, jsonb_build_object('points', $2::integer))
    ON CONFLICT (user_id) DO UPDATE SET
      state = jsonb_set(user_state.state, '{points}', to_jsonb($2::integer), true), updated_at = now()
  `, [referrerId, points.rows[0].points]);
}
