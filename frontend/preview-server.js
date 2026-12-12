import express from "express";
import session from "express-session";
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

export function createPreviewApp() {
  const app = express();
  const messages = [
    { id: randomUUID(), senderRole: "user", body: "Hello! Is the clinic open tomorrow?", createdAt: new Date().toISOString() },
    { id: randomUUID(), senderRole: "staff", body: "Hello! Yes, please contact the clinic for its opening hours.", createdAt: new Date().toISOString() }
  ];

  app.use(express.json({ limit: "16kb" }));
  app.use(session({
    secret: randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax" }
  }));
  app.post("/api/auth/demo", (req, res) => {
    const user = req.body?.profileType === "subscriber" ? patient : req.body?.profileType === "staff" ? staff : null;
    if (!user) return res.status(400).json({ error: "Preview supports only the Patient and Clinic Staff demo accounts." });
    req.session.user = user;
    res.json({ user, preview: true });
  });
  app.post("/api/auth/logout", (req, res, next) => {
    req.session.destroy(error => error ? next(error) : res.status(204).end());
  });
  app.get("/api/bootstrap", (req, res) => {
    res.json({ preview: true, sessionUser: req.session.user || null, userState: {}, redemptionQueue: [] });
  });
  app.get("/api/staff/patients", (req, res) => {
    if (req.session.user?.role !== "staff") return res.status(403).json({ error: "Staff access required." });
    const search = String(req.query.search || "").trim().toLowerCase();
    res.json({ patients: patient.name.toLowerCase().includes(search) ? [{
      id: patient.id, name: patient.name, isSubscribed: patient.isSubscribed, packageName: patient.packageName
    }] : [] });
  });
  app.get("/api/staff/conversations", (req, res) => {
    if (req.session.user?.role !== "staff") return res.status(403).json({ error: "Staff access required." });
    res.json({ conversations: [{ id: patient.id, name: patient.name }] });
  });
  app.get("/api/staff/appointments", (req, res) => {
    if (req.session.user?.role !== "staff") return res.status(403).json({ error: "Staff access required." });
    res.json({ appointments: [] });
  });
  app.route("/api/messages")
    .all((req, res, next) => {
      if (!req.session.user) return res.status(403).json({ error: "Choose a demo account first." });
      if (req.session.user.role === "staff" && (req.query.patientId || req.body?.patientId) !== patient.id) {
        return res.status(404).json({ error: "Demo patient not found." });
      }
      next();
    })
    .get((_req, res) => res.json({ messages: messages.slice(-200) }))
    .post((req, res) => {
      const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
      if (!body || body.length > 2000) return res.status(400).json({ error: "Enter a message of up to 2000 characters." });
      const message = { id: randomUUID(), senderRole: req.session.user.role, body, createdAt: new Date().toISOString() };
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
  const port = Number(process.env.PREVIEW_PORT || 4173);
  createPreviewApp().listen(port, "127.0.0.1", () => {
    console.log(`COMDX preview available at http://localhost:${port}`);
  });
}
