// Admin review of patients under 18. Main Admins see every branch, a secondary admin only their own.
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { requireRole } from "../middleware/auth.js";
import { branchAccess } from "../services/branch-scope.js";
import { httpError } from "../services/http.js";
import { creditReferrer } from "../services/referrals.js";
import { sendFile } from "../services/uploads.js";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function minorRoutes(pool, { email: sendEmail, loginUrl }) {
  const router = Router();
  const adminOnly = requireRole("admin");

  async function scope(req) {
    const access = await branchAccess(pool, req.session.user);
    if (access.error) throw httpError(access.status, access.error);
    return access.restricted ? access.branchId : null;
  }

  router.get("/admin/minor-consents", adminOnly, async (req, res) => {
    const branchId = await scope(req);
    const { rows } = await pool.query(`
      SELECT u.id, u.name, u.age, u.email, u.phone, b.name AS branch,
        c.guardian_name AS "guardianName", c.guardian_relationship AS "guardianRelationship",
        c.guardian_phone AS "guardianPhone", c.file_name AS "fileName", c.status,
        c.reject_reason AS "rejectReason", c.submitted_at AS "submittedAt",
        c.reviewed_at AS "reviewedAt", r.name AS "reviewedBy"
      FROM minor_consents c
      JOIN users u ON u.id = c.user_id
      LEFT JOIN branches b ON b.id = u.branch_id
      LEFT JOIN users r ON r.id = c.reviewed_by_user_id
      WHERE $1::text IS NULL OR u.branch_id = $1
      ORDER BY (c.status = 'Pending') DESC, c.submitted_at DESC LIMIT 200
    `, [branchId]);
    res.set("Cache-Control", "private, no-store").json({ requests: rows, emailReady: Boolean(sendEmail) });
  });

  router.get("/admin/minor-consents/:id/file", adminOnly, async (req, res) => {
    if (!uuidPattern.test(req.params.id)) throw httpError(404, "Consent form not found.");
    const branchId = await scope(req);
    const { rows } = await pool.query(`
      SELECT c.file_name AS name, c.file_mime AS mime, c.proof_data AS data
      FROM minor_consents c JOIN users u ON u.id = c.user_id
      WHERE c.user_id = $1 AND ($2::text IS NULL OR u.branch_id = $2)
    `, [req.params.id, branchId]);
    if (!rows.length) throw httpError(404, "Consent form not found.");
    sendFile(res, rows[0], { download: true });
  });

  router.post("/admin/minor-consents/:id/decision", adminOnly, async (req, res) => {
    const id = req.params.id;
    const decision = req.body?.decision;
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (!uuidPattern.test(id) || !["Approved", "Rejected"].includes(decision)) throw httpError(400, "Choose approve or reject.");
    if (decision === "Rejected" && !reason) throw httpError(400, "Give a reason so the patient knows what to correct.");
    const branchId = await scope(req);

    const client = await pool.connect();
    let account;
    try {
      await client.query("BEGIN");
      const found = await client.query(`
        SELECT u.id, u.name, u.email, u.referred_by_user_id AS "referrerId", c.status
        FROM minor_consents c JOIN users u ON u.id = c.user_id
        WHERE c.user_id = $1 AND ($2::text IS NULL OR u.branch_id = $2)
        FOR UPDATE OF c, u
      `, [id, branchId]);
      account = found.rows[0];
      if (!account) throw httpError(404, "Registration not found.");
      if (account.status !== "Pending") throw httpError(409, "This registration was already reviewed.");
      await client.query(`
        UPDATE minor_consents SET status = $2, reject_reason = $3, reviewed_by_user_id = $4, reviewed_at = now()
        WHERE user_id = $1
      `, [id, decision, decision === "Rejected" ? reason : "", req.session.user.id]);
      await client.query("UPDATE users SET status = $2, updated_at = now() WHERE id = $1",
        [id, decision === "Approved" ? "Active" : "Rejected"]);
      if (decision === "Approved") {
        await creditReferrer(client, account.referrerId, id, account.name);
        await client.query(`
          INSERT INTO notifications (id, recipient_user_id, audience, title, message)
          VALUES ($1, $2, 'Direct', 'Your account was approved', 'The clinic checked your parent or guardian consent form. Welcome to COMDX.')
        `, [randomUUID(), id]);
      }
      await client.query(`
        INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id)
        VALUES ($1, $2, $3, 'user', $4)
      `, [randomUUID(), req.session.user.id, `minor.${decision.toLowerCase()}`, id]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    let emailSent = false;
    if (sendEmail) {
      const text = decision === "Approved"
        ? `Hello ${account.name},\n\nYour COMDX account has been approved. You can now sign in with your email and password.${loginUrl ? `\n\n${loginUrl}` : ""}`
        : `Hello ${account.name},\n\nYour COMDX registration was not approved.\nReason: ${reason}\n\nYou can register again with the corrected details and consent form.${loginUrl ? `\n\n${loginUrl}` : ""}`;
      try {
        await sendEmail({ to: account.email, subject: `COMDX registration ${decision.toLowerCase()}`, text });
        emailSent = true;
      } catch {
        console.error("Registration decision email delivery failed.");
      }
    }
    res.json({ status: decision, emailSent });
  });

  return router;
}
