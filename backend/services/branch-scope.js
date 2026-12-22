// Resolves which branches a user may read or write clinic messages for.
// Staff are locked to the branch assigned on their user record; admins and patients may choose any branch.
export async function branchAccess(pool, user, requestedBranchId = "") {
  const requested = String(requestedBranchId || "").trim();
  let assigned = null;
  if (user.role === "staff") {
    const result = await pool.query(`SELECT branch_id AS "branchId" FROM users WHERE id = $1 AND role = 'staff'`, [user.id]);
    assigned = result.rows[0]?.branchId || null;
    if (!assigned) return { status: 403, error: "No branch is assigned to your account." };
    if (requested && requested !== assigned) return { status: 403, error: "You can only access your assigned branch." };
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
