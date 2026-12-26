import { randomUUID } from "node:crypto";
import { httpError } from "./http.js";
import { awardReferralPoints, PASS_PACKAGE_IDS } from "./referrals.js";
import { TIME_ZONE } from "./time.js";

// Only for check-up bookings submitted before free check-ups were withdrawn.
export const ANNUAL_CHECKUPS = 12;

// A Basic member may move up to Premium before the 365 days end. They pay the full Premium price for a new 365 days.
export const isUpgrade = (user, packageId) => user.package_id === "pkg-annual-999" && packageId === "pkg-premium-4999";

export function subscriptionPrice(user, pkg, now = new Date()) {
  const active = Boolean(user.is_subscribed && user.subscription_expires_at && new Date(user.subscription_expires_at) > now);
  const regular = Number(pkg.regular_price);
  const discount = active ? Math.round(regular * Number(pkg.subscriber_discount_pct) / 100) : 0;
  return { active, discount, amount: regular - discount };
}

const peso = value => `₱${Number(value).toLocaleString("en-PH")}`;

// Runs after staff verify the payment. `user` and `state` must already be locked by the caller.
export async function activateSubscription(client, { user, state, pkg, branchId, amount, method, now = new Date() }) {
  const previousExpiry = user.subscription_expires_at ? new Date(user.subscription_expires_at) : null;
  const active = Boolean(user.is_subscribed && previousExpiry && previousExpiry > now);
  const expiredRenewal = Boolean(previousExpiry && previousExpiry < now);
  const discount = Math.max(0, Number(pkg.regular_price) - amount);

  // A pass runs its full 365 days before another can be bought.
  if (active && !isUpgrade(user, pkg.id)) throw httpError(409, "This member's pass is still active. A new one can start only after it ends.");
  const expiresAt = new Date(now);
  expiresAt.setUTCFullYear(expiresAt.getUTCFullYear() + 1);
  expiresAt.setUTCHours(15, 59, 59, 999); // 11:59 PM in Manila

  const memberId = state.subscription?.memberId || `COMDX-${randomUUID().slice(0, 12).toUpperCase()}`;
  const firstSubscribedAt = user.first_subscribed_at || now;

  await client.query(`
    INSERT INTO subscriptions (id, user_id, branch_id, package_id, amount, member_id, status, started_at, expires_at)
    VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8)
  `, [randomUUID(), user.id, branchId, pkg.id, amount, memberId, now, expiresAt]);

  if (expiredRenewal) {
    await client.query(`
      INSERT INTO renewals (id, user_id, branch_id, package_id, expired_at, renewed_at, amount)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `, [`REN-${randomUUID().slice(0, 10).toUpperCase()}`, user.id, branchId, pkg.id, previousExpiry, now, amount]);
  }

  // CD points come from direct referrals only, and are forfeited when a pass expires.
  const points = previousExpiry && !active ? 0 : Number(user.points);
  const renewalCount = Number(user.renewal_count) + (expiredRenewal ? 1 : 0);
  await client.query(`
    UPDATE users SET is_subscribed = true, package_id = $2, package_name = $3,
      first_subscribed_at = COALESCE(first_subscribed_at, $4),
      first_subscription_branch_id = COALESCE(first_subscription_branch_id, $5),
      subscription_expires_at = $6, renewal_count = $7, points = $8,
      branch_id = COALESCE(branch_id, $5), updated_at = now()
    WHERE id = $1
  `, [user.id, pkg.id, pkg.name, firstSubscribedAt, branchId, expiresAt, renewalCount, points]);

  const transaction = {
    ref: `TXN-${randomUUID().slice(0, 12).toUpperCase()}`,
    date: now.toLocaleDateString("en-US", { timeZone: TIME_ZONE }),
    item: pkg.name,
    method,
    amount: peso(amount),
    discountSaved: discount > 0 ? `Saved ${peso(discount)} (${pkg.subscriber_discount_pct}% OFF)` : "Up to 50% Discount Unlocked",
    status: "Paid & Active"
  };
  await client.query(`
    INSERT INTO transactions (reference, user_id, branch_id, package_id, item, method, amount, status, data)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
  `, [transaction.ref, user.id, branchId, pkg.id, pkg.name, method, amount, transaction.status, JSON.stringify(transaction)]);

  if (PASS_PACKAGE_IDS.includes(pkg.id)) await awardReferralPoints(client, user.id);

  state.subscription = {
    packageId: pkg.id,
    packageName: pkg.name,
    memberId,
    validUntil: expiresAt.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: TIME_ZONE }),
    expiresAt: expiresAt.toISOString()
  };
  state.isSubscribed = true;
  state.points = points;
  state.firstSubscribedAt = firstSubscribedAt;
  state.firstSubscriptionBranchId = user.first_subscription_branch_id || branchId;
  state.renewalCount = renewalCount;
  state.transactions = [transaction, ...(state.transactions || [])];
  return { transaction, expiresAt };
}
