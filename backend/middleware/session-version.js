export function requireCurrentSession(pool) {
  return async (req, res, next) => {
    const user = req.session?.user;
    if (!user) return next();
    const result = await pool.query("SELECT auth_version, status FROM users WHERE id = $1", [user.id]);
    if (Number.isInteger(user.authVersion) &&
        result.rows[0]?.auth_version === user.authVersion &&
        (!result.rows[0]?.status || result.rows[0]?.status === "Active")) return next();
    req.session.destroy(error => {
      if (error) return next(error);
      res.clearCookie("comdx.sid");
      res.status(401).json({ error: "Your session has expired. Please sign in again." });
    });
  };
}
