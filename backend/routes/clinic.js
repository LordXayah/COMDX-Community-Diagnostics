import { setActor } from "../services/http.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { requireRole } from "../middleware/auth.js";
import { branchAccess } from "../services/branch-scope.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const statuses = new Set(["Requested", "Confirmed", "Completed", "Cancelled"]);

export function clinicRoutes(pool) {
  const router = Router();

  router.get("/staff/patients", requireRole("staff", "admin"), async (req, res) => {
    const search = String(req.query.search || "").trim();
    if (search.length > 100) return res.status(400).json({ error: "Search must be at most 100 characters." });
    const access = await branchAccess(pool, req.session.user);
    if (access.error) return res.status(access.status).json({ error: access.error });
    const result = await pool.query(`
      SELECT id, name, (is_subscribed AND subscription_expires_at > now()) AS "isSubscribed",
        CASE WHEN is_subscribed AND subscription_expires_at > now() THEN package_name ELSE 'Not Subscribed' END AS "packageName"
      FROM users WHERE role = 'user' AND position(lower($1) in lower(name)) > 0
        AND ($2::text IS NULL OR branch_id = $2 OR first_subscription_branch_id = $2
          OR EXISTS (SELECT 1 FROM clinic_messages m WHERE m.patient_id = users.id AND m.branch_id = $2)
          OR EXISTS (SELECT 1 FROM appointments a WHERE a.user_id = users.id AND a.branch_id = $2))
      ORDER BY name, id LIMIT 100
    `, [search, access.restricted ? access.branchId : null]);
    res.json({ patients: result.rows });
  });

  router.get("/staff/conversations", requireRole("staff", "admin"), async (req, res) => {
    const access = await branchAccess(pool, req.session.user, req.query.branchId);
    if (access.error) return res.status(access.status).json({ error: access.error });
    const branchFilter = access.branchId || null;
    if (branchFilter && !access.branches.some(branch => branch.id === branchFilter)) {
      return res.status(400).json({ error: "Choose a valid branch." });
    }
    const result = await pool.query(`
      SELECT u.id, u.name, u.name || ' - ' || home.name AS "displayName",
        b.id AS "branchId", b.name AS "branchName", max(m.created_at) AS "lastMessageAt"
      FROM clinic_messages m
      JOIN users u ON u.id = m.patient_id
      JOIN branches home ON home.id = u.branch_id
      JOIN branches b ON b.id = m.branch_id
      WHERE u.role = 'user' AND ($1::text IS NULL OR m.branch_id = $1)
      GROUP BY u.id, u.name, home.name, b.id, b.name
      ORDER BY max(m.created_at) DESC
    `, [branchFilter]);
    res.json({ conversations: result.rows, branches: access.branches });
  });

  async function patientForRequest(req, res) {
    const patientId = req.session.user.role === "user" ? req.session.user.id : String(req.query.patientId || req.body?.patientId || "");
    if (!uuid.test(patientId)) {
      res.status(400).json({ error: "Select a valid patient." });
      return null;
    }
    const patient = await pool.query(`
      SELECT u.id, u.name, b.name AS "homeBranchName"
      FROM users u LEFT JOIN branches b ON b.id = u.branch_id
      WHERE u.id = $1 AND u.role = 'user'
    `, [patientId]);
    if (!patient.rowCount) {
      res.status(404).json({ error: "Patient not found." });
      return null;
    }
    return patient.rows[0];
  }

  // Resolves the patient and branch for a message thread, enforcing staff branch assignments.
  async function threadForRequest(req, res, requestedBranchId) {
    const patient = await patientForRequest(req, res);
    if (!patient) return null;
    const access = await branchAccess(pool, req.session.user, requestedBranchId);
    if (access.error) {
      res.status(access.status).json({ error: access.error });
      return null;
    }
    const branch = access.branches.find(item => item.id === access.branchId) || null;
    if (!branch && String(requestedBranchId || "").trim()) {
      res.status(400).json({ error: "Choose a valid branch." });
      return null;
    }
    return { patient, patientId: patient.id, branch, branches: access.branches };
  }

  router.get("/messages", requireRole("user", "staff", "admin"), async (req, res) => {
    const thread = await threadForRequest(req, res, req.query.branchId);
    if (!thread) return;
    if (!thread.branch) return res.json({ branch: null, branches: thread.branches, messages: [] });
    const result = await pool.query(`
      SELECT id, body, sender_role AS "senderRole", sender_name AS "senderName", branch_id AS "branchId", created_at AS "createdAt"
      FROM (SELECT * FROM clinic_messages WHERE patient_id = $1 AND branch_id = $2 ORDER BY created_at DESC, id DESC LIMIT 200) recent
      ORDER BY created_at, id
    `, [thread.patientId, thread.branch.id]);
    res.json({
      branch: thread.branch,
      branches: thread.branches,
      patient: thread.patient,
      messages: result.rows
    });
  });

  router.post("/messages", requireRole("user", "staff", "admin"), async (req, res) => {
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    if (!body || body.length > 2000) return res.status(400).json({ error: "Enter a message of up to 2000 characters." });
    const thread = await threadForRequest(req, res, req.body?.branchId);
    if (!thread) return;
    if (!thread.branch) return res.status(400).json({ error: "Choose a branch to message." });
    const user = req.session.user;
    const senderName = String(user.name || "").trim() || (user.role === "user" ? "Patient" : "Clinic staff");
    const result = await pool.query(`
      INSERT INTO clinic_messages (id, patient_id, sender_id, sender_role, body, branch_id, sender_name)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, body, sender_role AS "senderRole", sender_name AS "senderName", branch_id AS "branchId", created_at AS "createdAt"
    `, [randomUUID(), thread.patientId, user.id, user.role, body, thread.branch.id, senderName]);
    res.status(201).json({ message: result.rows[0] });
  });

  router.get("/staff/appointments", requireRole("staff", "admin"), async (req, res) => {
    const access = await branchAccess(pool, req.session.user);
    if (access.error) return res.status(access.status).json({ error: access.error });
    const result = await pool.query(`
      SELECT a.id, u.name AS "patientName", b.name AS branch, a.service_name AS service,
        a.scheduled_at AS "scheduledAt", a.status
      FROM appointments a JOIN users u ON u.id = a.user_id JOIN branches b ON b.id = a.branch_id
      WHERE ($1::text IS NULL OR a.branch_id = $1)
      ORDER BY a.scheduled_at DESC, a.id
    `, [access.restricted ? access.branchId : null]);
    res.json({ appointments: result.rows });
  });

  async function changeAppointment(req, res, deleting) {
    const scheduledAt = deleting ? null : new Date(req.body?.scheduledAt);
    const status = req.body?.status;
    if (!deleting && (!req.body?.scheduledAt || Number.isNaN(scheduledAt.getTime()) || !statuses.has(status))) {
      return res.status(400).json({ error: "Choose a valid date, time, and appointment status." });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query("SELECT user_id, data, branch_id FROM appointments WHERE id = $1 FOR UPDATE", [req.params.id]);
      if (!result.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Appointment not found." });
      }
      const record = result.rows[0];
      const access = await branchAccess(client, req.session.user, record.branch_id);
      if (access.error) {
        await client.query("ROLLBACK");
        return res.status(access.status).json({ error: access.error });
      }
      const waiting = await client.query(
        "SELECT 1 FROM payment_requests WHERE appointment_id = $1 AND status = 'Pending'", [req.params.id]
      );
      if (waiting.rows.length) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Approve or reject this booking's payment first." });
      }
      const stateResult = await client.query("SELECT state FROM user_state WHERE user_id = $1 FOR UPDATE", [record.user_id]);
      const state = stateResult.rows[0]?.state || {};
      await setActor(client, req.session.user.id);
      if (deleting) {
        await client.query("DELETE FROM appointments WHERE id = $1", [req.params.id]);
        state.appointments = (state.appointments || []).filter(item => item.id !== req.params.id);
      } else {
        const appointment = {
          ...record.data,
          date: scheduledAt.toISOString(),
          status
        };
        await client.query("UPDATE appointments SET scheduled_at = $2, status = $3, data = $4::jsonb WHERE id = $1",
          [req.params.id, scheduledAt, status, JSON.stringify(appointment)]);
        state.appointments = (state.appointments || []).map(item => item.id === req.params.id ? appointment : item);
      }
      await client.query(`INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)
        ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [record.user_id, JSON.stringify(state)]);
      await client.query(`INSERT INTO audit_events (id, actor_user_id, event_type, entity_type, entity_id, branch_id, details)
        VALUES ($1, $2, $3, 'appointment', $4, $5, $6::jsonb)`,
      [randomUUID(), req.session.user.id, deleting ? "appointment.deleted" : "appointment.updated",
        req.params.id, record.branch_id, JSON.stringify(deleting ? {} : { scheduledAt: scheduledAt.toISOString(), status })]);
      await client.query("COMMIT");
      res.status(204).end();
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  router.put("/admin/appointments/:id", requireRole("admin"), (req, res) => changeAppointment(req, res, false));
  router.delete("/admin/appointments/:id", requireRole("admin"), (req, res) => changeAppointment(req, res, true));
  return router;
}
