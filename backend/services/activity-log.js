// Records who changed what. Request bodies are never stored whole, so passwords and files stay out.
const actions = [
  ["POST", /^\/api\/auth\/(login|demo)$/, "Signed in"],
  ["POST", /^\/api\/auth\/logout$/, "Signed out"],
  ["POST", /^\/api\/auth\/register$/, "Registered an account"],
  ["PUT", /^\/api\/state\/admin$/, "Saved admin changes (catalog, announcements or messages)"],
  ["PUT", /^\/api\/state\/me$/, "Updated their profile"],
  ["POST", /^\/api\/admin\/users$/, "Created an account"],
  ["DELETE", /^\/api\/admin\/users\/([^/]+)$/, "Deactivated an account"],
  ["POST", /^\/api\/admin\/users\/([^/]+)\/reactivate$/, "Reactivated an account"],
  ["PUT", /^\/api\/admin\/medicines\/([^/]+)$/, "Saved a medicine"],
  ["DELETE", /^\/api\/admin\/medicines\/([^/]+)$/, "Deleted a medicine"],
  ["POST", /^\/api\/calendar-events$/, "Added a calendar event"],
  ["DELETE", /^\/api\/calendar-events\/([^/]+)$/, "Deleted a calendar event"],
  ["PUT", /^\/api\/admin\/appointments\/([^/]+)$/, "Updated an appointment"],
  ["DELETE", /^\/api\/admin\/appointments\/([^/]+)$/, "Deleted an appointment"],
  ["POST", /^\/api\/payments$/, "Submitted a payment proof"],
  ["POST", /^\/api\/payments\/([^/]+)\/decision$/, "Reviewed a payment"],
  ["PUT", /^\/api\/payment-settings$/, "Changed the payment details"],
  ["POST", /^\/api\/messages$/, "Sent a message"],
  ["POST", /^\/api\/medical-documents$/, "Added a patient document"],
  ["DELETE", /^\/api\/medical-documents\/([^/]+)$/, "Removed a patient document"],
  ["POST", /^\/api\/rewards\/service-claims$/, "Requested a reward"],
  ["POST", /^\/api\/staff\/claims\/([^/]+)$/, "Reviewed a reward request"]
];
const safeFields = ["decision", "reason", "status", "role", "branchId", "purpose", "name", "title", "kind", "patientId"];

export function activityLog(pool) {
  return (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const path = req.originalUrl.split("?")[0];
    if (path === "/api/notifications/read") return next();
    let actorBefore;
    res.once("finish", () => {
      // Signing in creates the session user and signing out removes it, so check both ends.
      const actor = req.session?.user || actorBefore;
      if (res.statusCode >= 400 || !actor) return;
      const match = actions.find(([method, pattern]) => method === req.method && pattern.test(path));
      const details = Object.fromEntries(safeFields
        .filter(field => typeof req.body?.[field] === "string" && req.body[field])
        .map(field => [field, req.body[field].slice(0, 200)]));
      pool.query(
        "INSERT INTO activity_log (actor_user_id, actor_role, action, target_id, details) VALUES ($1, $2, $3, $4, $5::jsonb)",
        [actor.id, actor.role, match ? match[2] : `${req.method} ${path}`.slice(0, 200),
          (match && path.match(match[1])[1]) || "", JSON.stringify(details)]
      ).catch(error => console.error("Could not record activity:", error));
    });
    // The session is loaded by now, before any route changes it.
    actorBefore = req.session?.user;
    next();
  };
}
