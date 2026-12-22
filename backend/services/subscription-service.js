import { randomUUID } from "node:crypto";
import { TIME_ZONE } from "./time.js";

export const ANNUAL_CHECKUPS = 12;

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

  // Renewing early adds a year to the current expiry, so no paid days are lost.
  const expiresAt = new Date(active ? previousExpiry : now);
  expiresAt.setUTCFullYear(expiresAt.getUTCFullYear() + 1);
  if (!active) expiresAt.setUTCHours(15, 59, 59, 999); // 11:59 PM in Manila

  const unused = active
    ? Math.max(0, Number(state.subscription?.totalCheckups ?? ANNUAL_CHECKUPS) - Number(state.subscription?.usedCheckups || 0))
    : 0;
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

  const points = Number(user.points) + (pkg.id === "pkg-annual-999" ? 150 : 250);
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
    discountSaved: discount > 0 ? `Saved ${peso(discount)} (${pkg.subscriber_discount_pct}% OFF)` : "12 Free Check-ups + Up to 50% Discount Unlocked",
    status: "Paid & Active"
  };
  await client.query(`
    INSERT INTO transactions (reference, user_id, branch_id, package_id, item, method, amount, status, data)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
  `, [transaction.ref, user.id, branchId, pkg.id, pkg.name, method, amount, transaction.status, JSON.stringify(transaction)]);

  state.subscription = {
    packageId: pkg.id,
    packageName: pkg.name,
    memberId,
    validUntil: expiresAt.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: TIME_ZONE }),
    expiresAt: expiresAt.toISOString(),
    totalCheckups: ANNUAL_CHECKUPS + unused,
    usedCheckups: 0
  };
  state.isSubscribed = true;
  state.points = points;
  state.firstSubscribedAt = firstSubscribedAt;
  state.firstSubscriptionBranchId = user.first_subscription_branch_id || branchId;
  state.renewalCount = renewalCount;
  state.transactions = [transaction, ...(state.transactions || [])];
  return { transaction, expiresAt };
}
