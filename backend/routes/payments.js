import { Router } from "express";
import { randomUUID } from "node:crypto";
import { requireAuth, requireMainAdmin, requireRole } from "../middleware/auth.js";
import { branchAccess } from "../services/branch-scope.js";
import { httpError, withTransaction } from "../services/http.js";
import { serviceOffers } from "../services/service-offers.js";
import { rateLimit } from "../services/rate-limit.js";
import { activateSubscription, ANNUAL_CHECKUPS, isUpgrade, subscriptionPrice } from "../services/subscription-service.js";
import { products } from "../services/product-catalog.js";
import { manilaDate, parseManila } from "../services/time.js";
import { parseUpload, sendFile } from "../services/uploads.js";
import { loadUserState, storeUserState } from "../services/user-state.js";
import { branchIds, isCalendarDate, isPlainText, timePattern, uuidPattern } from "../services/validation.js";

export const BOOKING_FEE = 20;
export const paymentMethods = ["GCash", "Maya", "Bank Transfer", "Clinic Over-the-Counter"];
const MAX_PROOF_BYTES = 2 * 1024 * 1024;
const MAX_QR_BYTES = 1024 * 1024;
const MAX_PENDING_BOOKINGS = 5;
const settingFields = [
  ["ewalletName", "ewallet_name", 60], ["ewalletAccountName", "ewallet_account_name", 120], ["ewalletNumber", "ewallet_number", 40],
  ["bankName", "bank_name", 80], ["bankAccountName", "bank_account_name", 120], ["bankAccountNumber", "bank_account_number", 40],
  ["instructions", "instructions", 600]
];
const MAX_ACCOUNTS = 10;
const accountFields = [["name", 80], ["accountName", 120], ["number", 40], ["accountType", 40]];

// Extra accounts beyond the one e-wallet and one bank above.
function cleanAccounts(list) {
  if (!Array.isArray(list) || list.length > MAX_ACCOUNTS) throw httpError(400, `Add up to ${MAX_ACCOUNTS} more accounts.`);
  return list.map(item => {
    const account = { kind: item?.kind === "ewallet" ? "ewallet" : "bank" };
    for (const [key, limit] of accountFields) {
      const value = String(item?.[key] ?? "").trim();
      if (value.length > limit || !isPlainText(value)) throw httpError(400, "One of the payment accounts is too long or has invalid characters.");
      account[key] = value;
    }
    if (!account.name || !account.number) throw httpError(400, "Each added account needs its bank or e-wallet and a number.");
    return account;
  });
}

const peso = value => `₱${Number(value).toLocaleString("en-PH", { minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2 })}`;

async function readSettings(db) {
  const result = await db.query("SELECT * FROM payment_settings WHERE id = 1");
  const row = result.rows[0] || {};
  const settings = Object.fromEntries(settingFields.map(([key, column]) => [key, row[column] || ""]));
  settings.accounts = Array.isArray(row.accounts) ? row.accounts : [];
  settings.qrImage = row.qr_image ? `data:${row.qr_mime};base64,${row.qr_image.toString("base64")}` : null;
  settings.configured = Boolean(settings.qrImage || settings.ewalletNumber || settings.bankAccountNumber || settings.accounts.length);
  return settings;
}

const paymentColumns = `
  p.id, p.purpose, p.description, p.amount::float AS amount, p.method, p.reference_number AS "referenceNumber",
  p.status, p.rejection_reason AS "rejectionReason", p.created_at AS "createdAt", p.reviewed_at AS "reviewedAt",
  p.branch_id AS "branchId", b.name AS "branchName", u.name AS "patientName", u.email AS "patientEmail",
  r.name AS "reviewedBy", p.proof_name AS "proofName", p.proof_mime AS "proofMime"
  FROM payment_requests p
  JOIN users u ON u.id = p.user_id
  JOIN branches b ON b.id = p.branch_id
  LEFT JOIN users r ON r.id = p.reviewed_by_user_id
`;

// Validates a booking request and creates the appointment that waits for payment review.
async function reserveAppointment(client, user, body, appointmentFeeLabel) {
  if (body.kind === "checkup") throw httpError(400, "Free check-ups are no longer offered. Please book a service instead.");
  const kind = "service";
  const date = String(body.date || "");
  if (!isCalendarDate(date)) {
    throw httpError(400, "Choose a valid date.");
  }
  const pending = await client.query(
    "SELECT count(*)::int AS count FROM payment_requests WHERE user_id = $1 AND purpose = 'booking' AND status = 'Pending'",
    [user.id]
  );
  if (pending.rows[0].count >= MAX_PENDING_BOOKINGS) {
    throw httpError(409, "You already have several bookings waiting for verification. Please wait for the clinic to review them.");
  }

  let branchId, serviceId = null, serviceName, scheduledAt, price = 0;
  {
    branchId = String(body.branchId || "");
    const time = String(body.time || "");
    if (!branchIds.has(branchId) || !timePattern.test(time)) {
      throw httpError(400, "Select a valid service, branch, date, and time.");
    }
    scheduledAt = parseManila(date, time);
    if (scheduledAt <= new Date()) throw httpError(400, "Choose an appointment time in the future.");
    const offer = serviceOffers.find(item => item.id === body.serviceId);
    if (offer) {
      const subscribed = Boolean(user.is_subscribed && user.subscription_expires_at && new Date(user.subscription_expires_at) > new Date());
      ({ id: serviceId, name: serviceName } = offer);
      price = subscribed ? offer.subscriber : offer.regular;
    } else {
      const result = await client.query(
        "SELECT id, name, price FROM services WHERE id = $1 AND branch_id = $2 AND active = true",
        [String(body.serviceId || ""), branchId]
      );
      if (!result.rowCount) throw httpError(404, "That service is not available at the selected branch.");
      ({ id: serviceId, name: serviceName } = result.rows[0]);
      price = Number(result.rows[0].price);
    }
  }

  const branch = await client.query("SELECT name FROM branches WHERE id = $1", [branchId]);
  const id = `APT-${randomUUID().slice(0, 8).toUpperCase()}`;
  const appointment = {
    id,
    doctor: serviceName,
    service: serviceName,
    branch: branch.rows[0].name,
    date: `${date} at ${body.time}`,
    fee: `${peso(price)} at clinic · ${appointmentFeeLabel}`,
    status: "Pending Verification"
  };
  await client.query(`
    INSERT INTO appointments (id, user_id, branch_id, service_id, service_name, scheduled_at, fee, status, data)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
  `, [id, user.id, branchId, serviceId, serviceName, scheduledAt, price, appointment.status, JSON.stringify(appointment)]);
  return { branchId, appointment, details: { kind, date, serviceName, price } };
}

export function paymentRoutes(pool, secret = "test-only", { email: sendEmail } = {}) {
  const router = Router();
  const mainAdmin = requireMainAdmin(pool);

  router.get("/payment-settings", requireAuth, async (_req, res) => {
    res.json({ settings: await readSettings(pool), bookingFee: BOOKING_FEE, methods: paymentMethods });
  });

  router.put("/payment-settings", mainAdmin, async (req, res) => {
    const values = settingFields.map(([key, , limit]) => {
      const value = String(req.body?.[key] ?? "").trim();
      if (value.length > limit || (key !== "instructions" && !isPlainText(value))) {
        throw httpError(400, "One of the payment details is too long or has invalid characters.");
      }
      return value;
    });
    const qr = req.body?.qr
      ? parseUpload(req.body.qr, { types: ["image/png", "image/jpeg"], maxBytes: MAX_QR_BYTES, label: "QR code image" })
      : null;
    const removeQr = req.body?.removeQr === true;
    // Left out means "keep what is saved".
    const accounts = req.body?.accounts === undefined ? null : JSON.stringify(cleanAccounts(req.body.accounts));
    await withTransaction(pool, async client => {
      const columns = settingFields.map(([, column]) => column);
      await client.query("INSERT INTO payment_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
      await client.query(`
        UPDATE payment_settings SET ${columns.map((column, index) => `${column} = $${index + 1}`).join(", ")},
          qr_image = CASE WHEN $8::boolean THEN NULL ELSE COALESCE($9::bytea, qr_image) END,
          qr_mime = CASE WHEN $8::boolean THEN NULL ELSE COALESCE($10::text, qr_mime) END,
          accounts = COALESCE($12::jsonb, accounts),
          updated_by_user_id = $11, updated_at = now()
        WHERE id = 1
      `, [...values, removeQr, qr?.data || null, qr?.mime || null, req.session.user.id, accounts]);
      await client.query(`
        INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, details)
        VALUES ($1, $2, 'payment.settings.updated', 'payment_settings', $3::jsonb)
      `, [randomUUID(), req.session.user.id, JSON.stringify({ qrChanged: Boolean(qr) || removeQr })]);
    });
    res.json({ settings: await readSettings(pool) });
  });

  router.post("/payments", requireRole("user"),
    rateLimit(pool, secret, [{ kind: "payment-submit", value: req => req.session.user.id, maximum: 20, minutes: 60 }]),
    async (req, res) => {
      const purpose = String(req.body?.purpose || "");
      const method = String(req.body?.method || "");
      const referenceNumber = String(req.body?.referenceNumber || "").trim();
      if (!["booking", "subscription", "product"].includes(purpose) || !paymentMethods.includes(method)) {
        throw httpError(400, "Choose a valid payment method.");
      }
      if (referenceNumber.length > 60 || !isPlainText(referenceNumber)) throw httpError(400, "Enter a valid reference number.");
      const proof = parseUpload(req.body?.proof, { maxBytes: MAX_PROOF_BYTES, label: "Proof of payment" });
      if (method !== "Clinic Over-the-Counter" && !(await readSettings(pool)).configured) {
        return res.status(503).json({ error: "Online payment details are not set up yet. Please pay over the counter or contact the clinic." });
      }

      try {
        const payment = await withTransaction(pool, async client => {
          const userResult = await client.query("SELECT * FROM users WHERE id = $1 AND role = 'user' FOR UPDATE", [req.session.user.id]);
          const user = userResult.rows[0];
          if (!user) throw httpError(403, "Patient account required.");
          let branchId, amount, description, details, appointment = null, packageId = null;

          if (purpose === "booking") {
            amount = BOOKING_FEE;
            ({ branchId, appointment, details } = await reserveAppointment(client, user, req.body, `${peso(BOOKING_FEE)} booking fee for review`));
            description = `Booking fee: ${details.serviceName} on ${details.date}`;
          } else if (purpose === "product") {
            branchId = String(req.body?.branchId || "");
            const product = products.find(item => item.name === req.body?.productName);
            const quantity = Number(req.body?.quantity);
            if (!branchIds.has(branchId) || !product) throw httpError(400, "Select a valid product and branch.");
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw httpError(400, "Enter a quantity from 1 to 999.");
            amount = Math.round(product.price * quantity * 100) / 100;
            description = `Product: ${product.name} × ${quantity}`;
            details = { kind: "product", productName: product.name, quantity };
          } else {
            branchId = String(req.body?.branchId || "");
            if (!branchIds.has(branchId)) throw httpError(400, "Select a valid package and branch.");
            const result = await client.query(`
              SELECT p.* FROM packages p JOIN branch_packages bp ON bp.package_id = p.id
              WHERE p.id = $1 AND bp.branch_id = $2
            `, [String(req.body?.packageId || ""), branchId]);
            if (!result.rowCount) throw httpError(404, "That package is not available at the selected branch.");
            const pkg = result.rows[0];
            if (subscriptionPrice(user, pkg).active && !isUpgrade(user, pkg.id)) {
              const until = new Date(user.subscription_expires_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Manila" });
              throw httpError(409, `Your Community Health Care Pass is active until ${until}. You can subscribe again after it ends.`);
            }
            ({ amount } = subscriptionPrice(user, pkg));
            packageId = pkg.id;
            description = `Subscription: ${pkg.name}`;
            details = { kind: "subscription" };
          }

          const id = randomUUID();
          await client.query(`
            INSERT INTO payment_requests (id, user_id, branch_id, purpose, package_id, appointment_id, description, details,
              amount, method, reference_number, proof_name, proof_mime, proof_data, proof_sha256)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15)
          `, [id, user.id, branchId, purpose, packageId, appointment?.id || null, description, JSON.stringify(details),
            amount, method, referenceNumber, proof.name, proof.mime, proof.data, proof.sha256]);
          if (appointment) {
            const state = await loadUserState(client, user.id);
            state.appointments = [appointment, ...(state.appointments || [])];
            await storeUserState(client, user.id, state);
          }
          return { id, purpose, amount, description, status: "Pending", appointment };
        });
        res.status(201).json({ payment });
      } catch (error) {
        if (error.constraint === "payment_requests_unique_proof") {
          throw httpError(409, "This proof of payment file was already submitted.");
        }
        if (error.constraint === "payment_requests_one_pending_subscription") {
          throw httpError(409, "You already have a subscription payment waiting for verification.");
        }
        throw error;
      }
    });

  router.get("/payments", requireAuth, async (req, res) => {
    const user = req.session.user;
    let userId = null, branchId = null;
    if (user.role === "user") {
      userId = user.id;
    } else {
      const access = await branchAccess(pool, user);
      if (access.error) return res.status(access.status).json({ error: access.error });
      if (access.restricted) branchId = access.branchId;
    }
    const result = await pool.query(`
      SELECT ${paymentColumns}
      WHERE ($1::uuid IS NULL OR p.user_id = $1) AND ($2::text IS NULL OR p.branch_id = $2)
      ORDER BY (p.status = 'Pending') DESC, p.created_at DESC
      LIMIT 200
    `, [userId, branchId]);
    res.json({ payments: result.rows });
  });

  router.get("/payments/:id/proof", requireAuth, async (req, res) => {
    if (!uuidPattern.test(req.params.id)) throw httpError(404, "Payment not found.");
    const result = await pool.query(
      "SELECT user_id, branch_id, proof_name, proof_mime, proof_data FROM payment_requests WHERE id = $1",
      [req.params.id]
    );
    const payment = result.rows[0];
    let allowed = Boolean(payment) && payment.user_id === req.session.user.id;
    if (payment && ["staff", "admin"].includes(req.session.user.role)) {
      const access = await branchAccess(pool, req.session.user);
      allowed = !access.error && (!access.restricted || access.branchId === payment.branch_id);
    }
    if (!allowed) throw httpError(404, "Payment not found.");
    sendFile(res, { name: payment.proof_name, mime: payment.proof_mime, data: payment.proof_data });
  });

  router.post("/payments/:id/decision", requireRole("staff", "admin"), async (req, res) => {
    const decision = req.body?.decision;
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (!uuidPattern.test(req.params.id) || !["Approved", "Rejected"].includes(decision)) {
      throw httpError(400, "Choose Approved or Rejected.");
    }
    if (decision === "Rejected" && !reason) throw httpError(400, "Give the patient a reason for the rejection.");
    const access = await branchAccess(pool, req.session.user);
    if (access.error) return res.status(access.status).json({ error: access.error });

    let mail = null;
    await withTransaction(pool, async client => {
      const result = await client.query("SELECT * FROM payment_requests WHERE id = $1 FOR UPDATE", [req.params.id]);
      const payment = result.rows[0];
      if (!payment) throw httpError(404, "Payment not found.");
      if (access.restricted && access.branchId !== payment.branch_id) throw httpError(403, "This payment belongs to another branch.");
      if (payment.status !== "Pending") throw httpError(409, "This payment has already been reviewed.");

      const userResult = await client.query("SELECT * FROM users WHERE id = $1 FOR UPDATE", [payment.user_id]);
      const user = userResult.rows[0];
      const state = await loadUserState(client, user.id);
      const amount = Number(payment.amount);
      const approved = decision === "Approved";

      if (payment.purpose === "subscription" && approved) {
        const pkg = await client.query("SELECT * FROM packages WHERE id = $1", [payment.package_id]);
        await activateSubscription(client, { user, state, pkg: pkg.rows[0], branchId: payment.branch_id, amount, method: payment.method });
      }

      if (payment.purpose === "product" && approved) {
        const reference = `TXN-${randomUUID().slice(0, 12).toUpperCase()}`;
        const transaction = {
          ref: reference, date: manilaDate(), item: payment.description, method: payment.method,
          amount: peso(amount), discountSaved: "Product purchase", status: "Paid"
        };
        await client.query(`
          INSERT INTO transactions (reference, user_id, branch_id, item, method, amount, status, data)
          VALUES ($1, $2, $3, $4, $5, $6, 'Paid', $7::jsonb)
        `, [reference, user.id, payment.branch_id, payment.description, payment.method, amount, JSON.stringify(transaction)]);
        state.transactions = [transaction, ...(state.transactions || [])];
      }

      if (payment.purpose === "booking") {
        const details = payment.details;
        const current = (state.appointments || []).find(item => item.id === payment.appointment_id);
        const fee = `${details.kind === "service" ? `${peso(details.price)} at clinic` : "Free check-up"} · ${peso(amount)} booking fee ${approved ? "paid" : "rejected"}`;
        const update = { status: approved ? "Confirmed" : "Payment Rejected", fee };
        await client.query(
          "UPDATE appointments SET status = $2, data = data || $3::jsonb WHERE id = $1",
          [payment.appointment_id, update.status, JSON.stringify(update)]
        );
        if (current) Object.assign(current, update);

        if (approved) {
          const reference = `TXN-${randomUUID().slice(0, 12).toUpperCase()}`;
          const transaction = {
            ref: reference, date: manilaDate(), item: payment.description, method: payment.method,
            amount: peso(amount), discountSaved: "Booking fee", status: "Paid"
          };
          await client.query(`
            INSERT INTO transactions (reference, user_id, branch_id, item, method, amount, status, data)
            VALUES ($1, $2, $3, $4, $5, $6, 'Paid', $7::jsonb)
          `, [reference, user.id, payment.branch_id, payment.description, payment.method, amount, JSON.stringify(transaction)]);
          state.transactions = [transaction, ...(state.transactions || [])];

          if (details.kind === "checkup") {
            const subscription = state.subscription || {
              packageId: user.package_id, packageName: user.package_name, expiresAt: user.subscription_expires_at,
              memberId: `COMDX-${user.id.slice(0, 10)}`, totalCheckups: ANNUAL_CHECKUPS, usedCheckups: 0
            };
            if (Number(subscription.usedCheckups) >= Number(subscription.totalCheckups || ANNUAL_CHECKUPS)) {
              throw httpError(409, "This patient has no free check-up credits left.");
            }
            subscription.usedCheckups = Number(subscription.usedCheckups) + 1;
            state.subscription = subscription;
            state.medicalHistory = [{
              id: `MED-${randomUUID().slice(0, 8).toUpperCase()}`,
              date: details.date,
              service: `${details.serviceName} (Free Credit #${subscription.usedCheckups})`,
              doctor: "COMDX Attending Physician",
              coveredBy: "Annual Care Pass (Free)",
              vitals: "Scheduled • Pre-visit intake ready",
              diagnosis: "Upcoming scheduled consultation",
              prescription: "To be updated after visit"
            }, ...(state.medicalHistory || [])];
          }
        }
      }

      await storeUserState(client, user.id, state);
      await client.query(`
        UPDATE payment_requests SET status = $2, rejection_reason = $3, reviewed_by_user_id = $4, reviewed_at = now()
        WHERE id = $1
      `, [payment.id, decision, approved ? "" : reason, req.session.user.id]);
      const verified = {
        booking: "Your booking is confirmed.",
        subscription: "Your subscription is verified and now active.",
        product: `Your payment for ${payment.description.replace(/^Product: /, "")} is verified. You can claim it at the branch.`
      }[payment.purpose];
      const message = approved
        ? `Your payment of ${peso(amount)} was verified. ${verified}`
        : `Your payment of ${peso(amount)} was not accepted: ${reason}. Please submit a new proof of payment.`;
      const title = `Payment ${decision.toLowerCase()}: ${payment.description}`;
      await client.query(`
        INSERT INTO notifications (id, recipient_user_id, audience, title, message)
        VALUES ($1, $2, 'Patients', $3, $4)
      `, [`payment-${payment.id}`, user.id, title, message]);
      if (payment.purpose !== "booking") {
        await client.query(`
          INSERT INTO clinic_messages (id, patient_id, sender_id, sender_role, body, branch_id, sender_name)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
        `, [randomUUID(), user.id, req.session.user.id, req.session.user.role, message, payment.branch_id,
          req.session.user.name || "Clinic staff"]);
        mail = { to: user.email, subject: title, text: `Hello ${user.name},\n\n${message}` };
      }
      await client.query(`
        INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id, branch_id, details)
        VALUES ($1, $2, $3, 'payment', $4, $5, $6::jsonb)
      `, [randomUUID(), req.session.user.id, `payment.${decision.toLowerCase()}`, payment.id, payment.branch_id,
        JSON.stringify({ purpose: payment.purpose, amount, reason })]);
    });
    if (mail && sendEmail) {
      try {
        await sendEmail(mail);
      } catch {
        console.error("Payment decision email delivery failed.");
      }
    }
    res.status(204).end();
  });

  router.get("/attachments/:id", requireAuth, async (req, res) => {
    const result = await pool.query("SELECT name, mime, data FROM attachments WHERE id = $1", [String(req.params.id).slice(0, 64)]);
    if (!result.rows[0]) throw httpError(404, "Attachment not found.");
    sendFile(res, result.rows[0], { download: true });
  });

  return router;
}
