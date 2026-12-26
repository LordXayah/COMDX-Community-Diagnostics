// Result forms and medical certificates the clinic files for a patient to download.
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { branchAccess } from "../services/branch-scope.js";
import { httpError, withTransaction } from "../services/http.js";
import { parseUpload, sendFile } from "../services/uploads.js";
import { isPlainText, uuidPattern } from "../services/validation.js";

export const documentKinds = ["Result form", "Medical certificate", "Other document"];
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

export function documentRoutes(pool) {
  const router = Router();

  // The branch a staff member is limited to, or null for the Main Admin.
  async function branchLimit(user) {
    const access = await branchAccess(pool, user);
    if (access.error) throw httpError(access.status, access.error);
    return access.restricted ? access.branchId : null;
  }

  // Same patients a branch can find in the patient search.
  async function patientInScope(patientId, branchId) {
    if (!uuidPattern.test(patientId)) throw httpError(400, "Select a valid patient.");
    const result = await pool.query(`
      SELECT id, branch_id FROM users WHERE id = $1 AND role = 'user'
        AND ($2::text IS NULL OR branch_id = $2 OR first_subscription_branch_id = $2
          OR EXISTS (SELECT 1 FROM clinic_messages m WHERE m.patient_id = users.id AND m.branch_id = $2)
          OR EXISTS (SELECT 1 FROM appointments a WHERE a.user_id = users.id AND a.branch_id = $2))
    `, [patientId, branchId]);
    if (!result.rows[0]) throw httpError(404, "Patient not found.");
    return result.rows[0];
  }

  router.get("/medical-documents", requireAuth, async (req, res) => {
    let patientId = req.session.user.id;
    let branchId = null;
    if (req.session.user.role !== "user") {
      branchId = await branchLimit(req.session.user);
      patientId = (await patientInScope(String(req.query.patientId || ""), branchId)).id;
    }
    const result = await pool.query(`
      SELECT d.id, d.kind, d.title, d.file_name AS "fileName", d.created_at AS "createdAt", b.name AS "branchName"
      FROM medical_documents d JOIN branches b ON b.id = d.branch_id
      WHERE d.user_id = $1 AND d.removed_at IS NULL AND ($2::text IS NULL OR d.branch_id = $2)
      ORDER BY d.created_at DESC, d.id LIMIT 200
    `, [patientId, branchId]);
    res.json({ documents: result.rows });
  });

  async function findDocument(req) {
    if (!uuidPattern.test(req.params.id)) throw httpError(404, "Document not found.");
    const branchId = req.session.user.role === "user" ? null : await branchLimit(req.session.user);
    const result = await pool.query(`
      SELECT user_id, branch_id, file_name AS name, file_mime AS mime, file_data AS data
      FROM medical_documents WHERE id = $1 AND removed_at IS NULL
    `, [req.params.id]);
    const found = result.rows[0];
    const allowed = found && (req.session.user.role === "user"
      ? found.user_id === req.session.user.id
      : !branchId || found.branch_id === branchId);
    if (!allowed) throw httpError(404, "Document not found.");
    return found;
  }

  router.get("/medical-documents/:id/file", requireAuth, async (req, res) => {
    sendFile(res, await findDocument(req), { download: true });
  });

  router.post("/medical-documents", requireRole("staff", "admin"), async (req, res) => {
    const kind = String(req.body?.kind || "");
    const title = String(req.body?.title || "").trim();
    if (!documentKinds.includes(kind)) throw httpError(400, "Choose the type of document.");
    if (!title || title.length > 120 || !isPlainText(title)) throw httpError(400, "Enter a title of up to 120 characters.");
    const file = parseUpload(req.body?.file, { maxBytes: MAX_DOCUMENT_BYTES, label: "Document" });
    const branchId = await branchLimit(req.session.user);
    const patient = await patientInScope(String(req.body?.patientId || ""), branchId);
    const id = randomUUID();
    await withTransaction(pool, async client => {
      await client.query(`
        INSERT INTO medical_documents (id, user_id, branch_id, kind, title, file_name, file_mime, file_data, uploaded_by_user_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      `, [id, patient.id, branchId || patient.branch_id, kind, title, file.name, file.mime, file.data, req.session.user.id]);
      await client.query(`
        INSERT INTO notifications (id, recipient_user_id, audience, title, message)
        VALUES ($1, $2, 'Patients', $3, $4)
      `, [`document-${id}`, patient.id, `New ${kind.toLowerCase()}: ${title}`,
        "You can download it from Medical History."]);
    });
    res.status(201).json({ id });
  });

  router.delete("/medical-documents/:id", requireRole("staff", "admin"), async (req, res) => {
    await findDocument(req);
    await pool.query(
      "UPDATE medical_documents SET removed_at = now(), removed_by_user_id = $2 WHERE id = $1",
      [req.params.id, req.session.user.id]
    );
    res.status(204).end();
  });

  return router;
}
