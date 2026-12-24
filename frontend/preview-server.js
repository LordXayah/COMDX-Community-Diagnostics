import express from "express";
import session from "express-session";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rewardServices } from "../backend/services/reward-catalog.js";
import { serveDriveFolders } from "../backend/drive-folders.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const patient = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Alex Patient", email: "patient@example.test", username: "patient", role: "user", branchId: "baguio",
  isSubscribed: true, packageName: "Annual Care Pass", points: 0
};
const staff = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Sam Staff", email: "staff@example.test", username: "staff", role: "staff", branchId: "baguio"
};
const admin = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Alex Admin", email: "admin@example.test", username: "admin", role: "admin",
  adminLevel: "main", branchId: "baguio"
};
const demoAccounts = { subscriber: patient, staff, admin };
const demoBranch = { id: "baguio", name: "Baguio City" };
const demoBranches = [
  demoBranch,
  { id: "la-trinidad", name: "La Trinidad / Benguet" },
  { id: "cavite", name: "Imus City / Cavite" },
  { id: "la-union", name: "San Fernando City / La Union" },
  { id: "pampanga", name: "Porac / Pampanga" }
];

export function createPreviewApp() {
  const app = express();
  const publicDemo = process.env.PUBLIC_DEMO === "true";
  const demoAuthEnabled = process.env.NODE_ENV !== "production" || publicDemo;
  if (publicDemo && process.env.DATABASE_URL) {
    throw new Error("The public demo must not have a database connection.");
  }
  if (publicDemo) app.set("trust proxy", 1);
  const messages = [
    { id: randomUUID(), patientId: patient.id, senderRole: "user", senderName: patient.name, branchId: "baguio", body: "Hello! Is the clinic open tomorrow?", createdAt: new Date().toISOString() },
    { id: randomUUID(), patientId: patient.id, senderRole: "staff", senderName: staff.name, branchId: "baguio", body: "Hello! Yes, please contact the clinic for its opening hours.", createdAt: new Date().toISOString() }
  ];
  const calendarEvents = [
    {
      id: "00000000-0000-4000-8000-000000000027", branchId: "baguio", branch: "Baguio City",
      title: "Soft Launching of COMDX-1774 Healthcare Network System", date: "2026-12-27",
      startTime: "13:00", endTime: "17:00", audience: "General Public",
      location: "Virtual Platform via Zoom", topic: "Soft launching",
      registrationUrl: "https://forms.gle/Spf2WHC9z5mauVBC6"
    },
    {
      id: "00000000-0000-4000-8000-000000000028", branchId: "cavite", branch: "Imus City / Cavite",
      title: "Soft Launching of COMDX-1774 Healthcare Network System", date: "2026-12-28",
      startTime: "13:00", endTime: "17:00", audience: "General Public",
      location: "ANADECO, Anabu 2F, Imus City Cavite", topic: "Soft launching",
      registrationUrl: "https://forms.gle/Spf2WHC9z5mauVBC6"
    }
  ];
  const previewAccounts = [];
  const isBranchRestricted = user =>
    user?.role === "staff" || (user?.role === "admin" && user?.adminLevel === "secondary");
  const isMainAdmin = user => user?.role === "admin" && user?.adminLevel !== "secondary";

  app.use(express.json({ limit: "16kb" }));
  app.use(session({
    secret: randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: publicDemo, maxAge: 60 * 60 * 1000 }
  }));
  function signIn(req, res, next, user, branchId = user.branchId) {
    req.session.regenerate(error => {
      if (error) return next(error);
      req.session.user = user;
      req.session.save(saveError => saveError ? next(saveError) : res.json({ user, preview: true, branchId }));
    });
  }
  app.post("/api/auth/login", (req, res, next) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const account = [...[patient, staff, admin], ...previewAccounts].find(item => item.email === email);
    const expectedPassword = account?.previewPassword || "preview-only";
    const user = account ? { ...account } : null;
    if (user) delete user.previewPassword;
    if (user?.status === "Inactive") return res.status(403).json({ error: "This account has been revoked. Contact a Main Admin." });
    if (!user || req.body?.password !== expectedPassword) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    signIn(req, res, next, user, user.branchId);
  });
  app.get("/api/auth/reset-methods", (_req, res) => res.json({ email: false, sms: false }));
  app.post(["/api/auth/forgot-password", "/api/auth/reset-password"], (_req, res) => {
    res.status(503).json({ error: "Password reset requires the full app and configured email service; it is unavailable in the preview." });
  });
  app.post("/api/auth/demo", (req, res, next) => {
    if (!demoAuthEnabled) return res.status(403).json({ error: "Testing role switching is disabled." });
    const profileType = req.body?.profileType;
    const user = Object.hasOwn(demoAccounts, profileType) ? demoAccounts[profileType] : null;
    if (!user) return res.status(400).json({ error: "Unknown testing account." });
    signIn(req, res, next, user);
  });
  app.post("/api/auth/logout", (req, res, next) => {
    req.session.destroy(error => error ? next(error) : res.status(204).end());
  });
  app.get("/api/bootstrap", (req, res) => {
    res.json({
      preview: true, publicDemo, demoAuthEnabled, sessionUser: req.session.user || null,
      readNotificationIds: req.session.readNotificationIds || [], userState: {}, redemptionQueue: [], rewardServices
    });
  });
  app.get("/api/genealogy", (req, res) => {
    if (req.session.user?.role !== "user") return res.status(403).json({ error: "Choose the demo subscriber first." });
    res.json({ direct: [], indirect: [] });
  });
  app.post("/api/notifications/read", (req, res) => {
    if (!req.session.user) return res.status(403).json({ error: "Choose a demo account first." });
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(id => typeof id === "string").slice(0, 500) : [];
    const readIds = Array.from(new Set([...(req.session.readNotificationIds || []), ...ids]));
    if (readIds.length > 500 || readIds.some(id => id.length > 200)) {
      return res.status(400).json({ error: "Too many notification IDs for the preview session." });
    }
    req.session.readNotificationIds = readIds;
    res.status(204).end();
  });
  app.put("/api/state/admin", (req, res) => {
    if (!isMainAdmin(req.session.user)) return res.status(403).json({ error: "Main Admin access required." });
    res.status(204).end();
  });
  app.post("/api/admin/users", (req, res) => {
    if (publicDemo) return res.status(403).json({ error: "Changes are disabled in the public demo." });
    if (req.session.user?.role !== "admin") return res.status(403).json({ error: "Admin access required." });
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const username = String(req.body?.username || email.split("@")[0]).trim();
    const password = String(req.body?.password || "");
    const role = String(req.body?.role || "user");
    const branchId = String(req.body?.branchId || "");
    if (role === "admin" && !isMainAdmin(req.session.user)) {
      return res.status(403).json({ error: "Only a Main Admin can create another administrator." });
    }
    if (isBranchRestricted(req.session.user) && branchId !== req.session.user.branchId) {
      return res.status(403).json({ error: "You can only create accounts for your assigned branch." });
    }
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        username.length < 2 || password.length < 8 || password.length > 200 ||
        !["user", "staff", "admin"].includes(role) ||
        !demoBranches.some(branch => branch.id === branchId)) {
      return res.status(400).json({ error: "Enter valid account details, role, branch, and a password of at least 8 characters." });
    }
    if ([patient, staff, admin, ...previewAccounts].some(account => account.email === email || account.username === username)) {
      return res.status(409).json({ error: "An account already uses that email or username." });
    }
    const branch = demoBranches.find(item => item.id === branchId);
    const account = {
      id: randomUUID(), name, email, username, role,
      adminLevel: role === "admin"
        ? (["main", "secondary"].includes(String(req.body?.adminLevel)) ? String(req.body.adminLevel) : "secondary")
        : undefined,
      branchId,
      referralCode: `COMDX-${randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`,
      previewPassword: password, isSubscribed: false,
      packageName: role === "admin" ? "Admin Role" : role === "staff" ? "Staff Role" : "Not Subscribed",
      points: 0, status: "Active", joinedAt: new Date().toISOString()
    };
    previewAccounts.push(account);
    res.status(201).json({ user: { ...account, previewPassword: undefined, branch: branch.name }, preview: true });
  });
  app.delete("/api/admin/users/:id", (req, res) => {
    if (publicDemo) return res.status(403).json({ error: "Changes are disabled in the public demo." });
    if (!isMainAdmin(req.session.user)) return res.status(403).json({ error: "Main Admin access required." });
    if (req.params.id === req.session.user.id) return res.status(409).json({ error: "A Main Admin cannot revoke their own account." });
    const accounts = [admin, ...previewAccounts];
    const activeMainAdmins = accounts.filter(account => account.role === "admin" && account.adminLevel === "main" && account.status !== "Inactive");
    if (activeMainAdmins.length <= 1) return res.status(409).json({ error: "The final Main Admin cannot be revoked." });
    const target = accounts.find(account => account.id === req.params.id && account.role === "admin" && account.adminLevel === "main" && account.status !== "Inactive");
    if (!target) return res.status(404).json({ error: "Active Main Admin account not found." });
    target.status = "Inactive";
    target.authVersion = Number(target.authVersion || 0) + 1;
    res.status(204).end();
  });
  app.get("/api/calendar-events", (req, res) => {
    if (!req.session.user) return res.status(403).json({ error: "Choose a demo account first." });
    res.json({ events: calendarEvents.slice().sort((a, b) => a.date.localeCompare(b.date)) });
  });
  app.post("/api/calendar-events", (req, res) => {
    if (publicDemo) return res.status(403).json({ error: "Changes are disabled in the public demo." });
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    const requestedBranch = String(req.body?.branchId || "");
    if (isBranchRestricted(req.session.user) && requestedBranch && requestedBranch !== req.session.user.branchId) {
      return res.status(403).json({ error: "You can only manage calendar events for your assigned branch." });
    }
    const branchId = isBranchRestricted(req.session.user) ? req.session.user.branchId : requestedBranch;
    if (!demoBranches.some(branch => branch.id === branchId)) return res.status(400).json({ error: "Choose a valid branch." });
    const title = String(req.body?.title || "").trim();
    const date = String(req.body?.date || "");
    if (title.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: "Enter valid calendar event details." });
    }
    const event = {
      id: randomUUID(), branchId, branch: demoBranches.find(branch => branch.id === branchId).name,
      title, date, startTime: String(req.body?.startTime || ""), endTime: String(req.body?.endTime || ""),
      audience: String(req.body?.audience || "General Public").trim(),
      location: String(req.body?.location || "").trim(), topic: String(req.body?.topic || "").trim(),
      registrationUrl: String(req.body?.registrationUrl || "").trim()
    };
    calendarEvents.push(event);
    res.status(201).json({ event });
  });
  app.delete("/api/calendar-events/:id", (req, res) => {
    if (publicDemo) return res.status(403).json({ error: "Changes are disabled in the public demo." });
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    const index = calendarEvents.findIndex(event =>
      event.id === req.params.id && (!isBranchRestricted(req.session.user) || event.branchId === req.session.user.branchId)
    );
    if (index < 0) return res.status(404).json({ error: "Calendar event not found for your branch." });
    calendarEvents.splice(index, 1);
    res.status(204).end();
  });
  app.get("/api/staff/patients", (req, res) => {
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    const search = String(req.query.search || "").trim().toLowerCase();
    const canSeePatient = !isBranchRestricted(req.session.user) || req.session.user.branchId === patient.branchId;
    res.json({ patients: canSeePatient && patient.name.toLowerCase().includes(search) ? [{
      id: patient.id, name: patient.name, isSubscribed: patient.isSubscribed, packageName: patient.packageName
    }] : [] });
  });
  app.get("/api/staff/conversations", (req, res) => {
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    const branchId = isBranchRestricted(req.session.user) ? req.session.user.branchId : null;
    const conversations = [...new Set(messages.filter(message => !branchId || message.branchId === branchId).map(message => message.branchId))]
      .map(id => ({ id: patient.id, name: patient.name, displayName: `${patient.name} - ${demoBranch.name}`, branchId: id, branchName: demoBranches.find(branch => branch.id === id)?.name || id }));
    res.json({ conversations });
  });
  app.get("/api/staff/appointments", (req, res) => {
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    res.json({ appointments: [] });
  });
  app.route("/api/messages")
    .all((req, res, next) => {
      if (!req.session.user) return res.status(403).json({ error: "Choose a demo account first." });
      if (["staff", "admin"].includes(req.session.user.role) && (req.query.patientId || req.body?.patientId) !== patient.id) {
        return res.status(404).json({ error: "Demo patient not found." });
      }
      next();
    })
    .get((req, res) => {
      const requested = String(req.query.branchId || "");
      if (isBranchRestricted(req.session.user) && requested && requested !== req.session.user.branchId) {
        return res.status(403).json({ error: "You can only access your assigned branch." });
      }
      const branchId = isBranchRestricted(req.session.user) ? req.session.user.branchId : requested || patient.branchId;
      const branch = demoBranches.find(item => item.id === branchId);
      return res.json({
        branch,
        branches: isBranchRestricted(req.session.user)
          ? demoBranches.filter(branch => branch.id === req.session.user.branchId)
          : demoBranches,
        patient: { id: patient.id, name: patient.name, homeBranchName: demoBranch.name },
        messages: messages.filter(message => message.branchId === branch?.id).slice(-200)
      });
    })
    .post((req, res) => {
      if (publicDemo) return res.status(403).json({ error: "Sending messages is disabled in the public demo." });
      const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
      if (!body || body.length > 2000) return res.status(400).json({ error: "Enter a message of up to 2000 characters." });
      const branchId = isBranchRestricted(req.session.user)
        ? req.session.user.branchId
        : String(req.body?.branchId || patient.branchId);
      if (!demoBranches.some(branch => branch.id === branchId)) return res.status(400).json({ error: "Choose a valid branch." });
      const message = {
        id: randomUUID(), patientId: patient.id,
        senderRole: req.session.user.role,
        senderName: req.session.user.name, branchId, body, createdAt: new Date().toISOString()
      };
      messages.push(message);
      res.status(201).json({ message });
    });
  app.use("/api", (_req, res) => {
    res.status(503).json({ error: "This action is unavailable in the messaging prototype. Use the full app with PostgreSQL." });
  });
  serveDriveFolders(app);
  app.use(express.static(currentDirectory, { index: false }));
  app.get("/", (_req, res) => res.sendFile(path.join(currentDirectory, "COMDX.html")));
  app.get("/Draft.html", (_req, res) => res.redirect(301, "/COMDX.html"));
  app.use((_req, res) => res.status(404).send("Page not found."));
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const publicDemo = process.env.PUBLIC_DEMO === "true";
  const port = Number(publicDemo ? (process.env.PORT || 4173) : (process.env.PREVIEW_PORT || 4173));
  const host = publicDemo ? "0.0.0.0" : "127.0.0.1";
  createPreviewApp().listen(port, host, () => {
    console.log(`COMDX ${publicDemo ? "public demo" : "preview"} listening on ${host}:${port}`);
  });
}
