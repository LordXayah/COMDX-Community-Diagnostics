import express from "express";
import session from "express-session";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rewardServices } from "../backend/services/reward-catalog.js";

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
  name: "Alex Admin", email: "admin@example.test", username: "admin", role: "admin", branchId: "baguio"
};
const demoAccounts = { subscriber: patient, staff, admin };

export function createPreviewApp() {
  const app = express();
  const publicDemo = process.env.PUBLIC_DEMO === "true";
  const demoAuthEnabled = process.env.NODE_ENV !== "production" || publicDemo;
  if (publicDemo && process.env.DATABASE_URL) {
    throw new Error("The public demo must not have a database connection.");
  }
  if (publicDemo) app.set("trust proxy", 1);
  const messages = [
    { id: randomUUID(), senderRole: "user", body: "Hello! Is the clinic open tomorrow?", createdAt: new Date().toISOString() },
    { id: randomUUID(), senderRole: "staff", body: "Hello! Yes, please contact the clinic for its opening hours.", createdAt: new Date().toISOString() }
  ];

  app.use(express.json({ limit: "16kb" }));
  app.use(session({
    secret: randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", secure: publicDemo, maxAge: 60 * 60 * 1000 }
  }));
  function signIn(req, res, next, user) {
    req.session.regenerate(error => {
      if (error) return next(error);
      req.session.user = user;
      req.session.save(saveError => saveError ? next(saveError) : res.json({ user, preview: true }));
    });
  }
  app.post("/api/auth/login", (req, res, next) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const user = [patient, staff, admin].find(account => account.email === email);
    if (!user || req.body?.password !== "preview-only") {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    signIn(req, res, next, user);
  });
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
  app.get("/api/staff/patients", (req, res) => {
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    const search = String(req.query.search || "").trim().toLowerCase();
    res.json({ patients: patient.name.toLowerCase().includes(search) ? [{
      id: patient.id, name: patient.name, isSubscribed: patient.isSubscribed, packageName: patient.packageName
    }] : [] });
  });
  app.get("/api/staff/conversations", (req, res) => {
    if (!["staff", "admin"].includes(req.session.user?.role)) return res.status(403).json({ error: "Staff access required." });
    res.json({ conversations: [{ id: patient.id, name: patient.name }] });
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
    .get((_req, res) => res.json({ messages: messages.slice(-200) }))
    .post((req, res) => {
      if (publicDemo) return res.status(403).json({ error: "Sending messages is disabled in the public demo." });
      const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
      if (!body || body.length > 2000) return res.status(400).json({ error: "Enter a message of up to 2000 characters." });
      const message = { id: randomUUID(), senderRole: req.session.user.role === "user" ? "user" : "staff", body, createdAt: new Date().toISOString() };
      messages.push(message);
      res.status(201).json({ message });
    });
  app.use("/api", (_req, res) => {
    res.status(503).json({ error: "This action is unavailable in the messaging prototype. Use the full app with PostgreSQL." });
  });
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
