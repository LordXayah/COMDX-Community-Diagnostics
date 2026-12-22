import { Router } from "express";
import { requireMainAdmin } from "../middleware/auth.js";

const pageSize = 50;
// Each query returns: at, title, person, details. $1 is the search text.
const queries = {
  history: `
    SELECT a.occurred_at AS at, a.action AS title,
      concat_ws(' · ', COALESCE(u.name, 'Unknown account'), u.email, a.actor_role) AS person,
      a.details || jsonb_strip_nulls(jsonb_build_object('record', NULLIF(a.target_id, ''))) AS details
    FROM activity_log a LEFT JOIN users u ON u.id = a.actor_user_id
    WHERE $1 = '' OR concat_ws(' ', u.name, u.email, a.action, a.target_id, a.details::text) ILIKE '%' || $1 || '%'
    ORDER BY a.id DESC`,
  payments: `
    SELECT p.created_at AS at, concat('₱', p.amount, ' · ', p.status, ' · ', p.description) AS title,
      concat_ws(' · ', u.name, u.email, b.name) AS person,
      jsonb_strip_nulls(jsonb_build_object('method', p.method, 'reference', NULLIF(p.reference_number, ''),
        'reviewedBy', r.name, 'reviewedAt', p.reviewed_at, 'rejectionReason', NULLIF(p.rejection_reason, ''))) AS details
    FROM payment_requests p
      JOIN users u ON u.id = p.user_id JOIN branches b ON b.id = p.branch_id
      LEFT JOIN users r ON r.id = p.reviewed_by_user_id
    WHERE $1 = '' OR concat_ws(' ', u.name, u.email, b.name, p.description, p.status, p.method, p.reference_number) ILIKE '%' || $1 || '%'
    ORDER BY p.created_at DESC, p.id`,
  transactions: `
    SELECT t.created_at AS at, concat('₱', t.amount, ' · ', t.status, ' · ', t.item) AS title,
      concat_ws(' · ', u.name, u.email, b.name) AS person,
      jsonb_build_object('reference', t.reference, 'method', t.method) AS details
    FROM transactions t JOIN users u ON u.id = t.user_id JOIN branches b ON b.id = t.branch_id
    WHERE $1 = '' OR concat_ws(' ', u.name, u.email, b.name, t.item, t.status, t.method, t.reference) ILIKE '%' || $1 || '%'
    ORDER BY t.created_at DESC, t.reference`,
  archive: `
    SELECT a.deleted_at AS at,
      concat(replace(a.record_type, '_', ' '), ': ',
        COALESCE(a.data ->> 'title', a.data ->> 'name', a.data ->> 'service_name', a.data ->> 'item', a.record_id)) AS title,
      CASE WHEN u.id IS NULL THEN 'Removed by: not recorded' ELSE concat('Removed by ', u.name, ' · ', u.email) END AS person,
      a.data AS details
    FROM archived_records a LEFT JOIN users u ON u.id = a.deleted_by_user_id
    WHERE $1 = '' OR concat_ws(' ', u.name, u.email, a.record_type, a.record_id, a.data::text) ILIKE '%' || $1 || '%'
    ORDER BY a.id DESC`
};

// Read-only on purpose: the app offers no way to edit or erase history or archived records.
export function recordRoutes(pool) {
  const router = Router();
  router.get("/records/:kind", requireMainAdmin(pool), async (req, res) => {
    const sql = Object.hasOwn(queries, req.params.kind) && queries[req.params.kind];
    if (!sql) return res.status(404).json({ error: "Unknown record type." });
    const search = String(req.query.q || "").trim().slice(0, 100).replace(/[\\%_]/g, "\\$&");
    const page = Math.min(10_000, Math.max(0, Number.parseInt(req.query.page, 10) || 0));
    const result = await pool.query(`${sql} LIMIT ${pageSize + 1} OFFSET ${page * pageSize}`, [search]);
    res.json({ rows: result.rows.slice(0, pageSize), hasMore: result.rows.length > pageSize });
  });
  return router;
}
