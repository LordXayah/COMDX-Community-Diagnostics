export function requireAuth(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({ error: "Authentication required." });
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session?.user || !roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: "You do not have permission to perform this action." });
    }
    next();
  };
}

// The admin level is read from the database on every request, never from the session.
export function requireMainAdmin(pool) {
  return async (req, res, next) => {
    if (req.session?.user?.role !== "admin") return res.status(403).json({ error: "Main Admin access required." });
    const result = await pool.query(
      "SELECT admin_level FROM users WHERE id = $1 AND role = 'admin'",
      [req.session.user.id]
    );
    if (result.rows[0]?.admin_level !== "main") {
      return res.status(403).json({ error: "Only the permanent Main Admin can perform this action." });
    }
    next();
  };
}
