// Resolves which branches a user may read or write clinic messages for.
// Staff are locked to the branch assigned on their user record; admins and patients may choose any branch.
export async function branchAccess(pool, user, requestedBranchId = "") {
  const requested = String(requestedBranchId || "").trim();
  let assigned = null;
  if (user.role === "staff" || user.role === "admin") {
    const result = await pool.query(`
      SELECT branch_id AS "branchId", admin_level AS "adminLevel", role
      FROM users WHERE id = $1 AND role = $2
    `, [user.id, user.role]);
    if (!result.rows[0]) return { status: 403, error: "Your account is no longer available." };
    assigned = result.rows[0]?.branchId || null;
    const restricted = user.role === "staff" || result.rows[0]?.adminLevel === "secondary";
    if (restricted && !assigned) return { status: 403, error: "No branch is assigned to your account." };
    if (restricted && requested && requested !== assigned) {
      return { status: 403, error: "You can only access your assigned branch." };
    }
    if (!restricted) assigned = null;
  }
  const branches = assigned
    ? await pool.query("SELECT id, name FROM branches WHERE id = $1", [assigned])
    : await pool.query("SELECT id, name FROM branches ORDER BY name");
  return {
    restricted: Boolean(assigned),
    branchId: assigned || requested,
    branches: branches.rows
  };
}
