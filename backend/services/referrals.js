import { randomUUID } from "node:crypto";

export const REFERRAL_POINTS = 600;
export const PASS_PACKAGE_IDS = ["pkg-annual-999", "pkg-premium-4999"];

// Records who referred a new account. Points wait until that account buys a Health Care Pass.
export async function recordReferral(client, referrerId, userId, name) {
  if (!referrerId) return;
  await client.query(
    "INSERT INTO referrals (id, referrer_user_id, referred_user_id, referred_name) VALUES ($1, $2, $3, $4)",
    [randomUUID(), referrerId, userId, name]
  );
}

// Called when a pass is activated. Each referral is settled once, at the first activation,
// and pays only if the referrer's own pass is active at that moment.
export async function awardReferralPoints(client, referredUserId) {
  const settled = await client.query(`
    UPDATE referrals SET points_awarded_at = now()
    WHERE referred_user_id = $1 AND points_awarded_at IS NULL RETURNING referrer_user_id
  `, [referredUserId]);
  const referrerId = settled.rows[0]?.referrer_user_id;
  if (!referrerId) return;
  const points = await client.query(`
    UPDATE users SET points = points + $2, updated_at = now()
    WHERE id = $1 AND role = 'user' AND is_subscribed AND subscription_expires_at > now() RETURNING points
  `, [referrerId, REFERRAL_POINTS]);
  if (!points.rows[0]) return;
  await client.query(`
    INSERT INTO user_state (user_id, state) VALUES ($1, jsonb_build_object('points', $2::integer))
    ON CONFLICT (user_id) DO UPDATE SET
      state = jsonb_set(user_state.state, '{points}', to_jsonb($2::integer), true), updated_at = now()
  `, [referrerId, points.rows[0].points]);
}
