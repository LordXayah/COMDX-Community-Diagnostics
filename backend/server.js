import "dotenv/config";
import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db/pool.js";
import authRoutes from "./routes/auth.js";
import apiRoutes from "./routes/api.js";
import { clinicRoutes } from "./routes/clinic.js";
import { passwordResetRoutes } from "./routes/password-reset.js";
import { requireCurrentSession } from "./middleware/session-version.js";
import { requireAuth, requireRole } from "./middleware/auth.js";
import { clientIp } from "./services/client-ip.js";
import { paymentRoutes } from "./routes/payments.js";
import { recordRoutes } from "./routes/records.js";
import { documentRoutes } from "./routes/documents.js";
import { activityLog } from "./services/activity-log.js";
import { rateLimit } from "./services/rate-limit.js";
import { createEmailSender } from "./services/notifier.js";
import { sendExpiryReminders } from "./services/expiry-reminders.js";
import { minorRoutes } from "./routes/minors.js";
import { signupVerification } from "./routes/signup-verification.js";
import { serveDriveFolders } from "./drive-folders.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendDirectory = path.resolve(currentDirectory, "../frontend");
const app = express();
const PgSessionStore = connectPgSimple(session);
const port = Number(process.env.PORT || 3000);
const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET must be set to a random value of at least 32 characters.");
}

app.disable("x-powered-by");
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://unpkg.com"],
      // The page still uses inline event handlers; injected <script> elements remain blocked.
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === "production" ? [] : null
    }
  }
}));
app.use(session({
  name: "comdx.sid",
  store: new PgSessionStore({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: true,
    pruneSessionInterval: 60 * 15
  }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));
// Uploads are only accepted on the routes that need them, and only from the right kind of user.
app.use(["/api/payments", "/api/payment-settings"], requireAuth, express.json({ limit: "3mb" }));
app.use("/api/medical-documents", requireAuth, express.json({ limit: "3mb" }));
app.use("/api/state/admin", requireRole("admin"), express.json({ limit: "10mb" }));
app.use("/api/state/me", requireRole("user"), express.json({ limit: "1mb" }));
app.use("/api/auth/register", express.json({ limit: "3mb" }));
app.use(express.json({ limit: "100kb" }));

app.use("/api", activityLog(pool));

const email = createEmailSender();
// Checked hourly and whenever the app is opened, because a sleeping host runs no timers.
const remindExpiring = () => sendExpiryReminders(pool, email).catch(error => console.error("Expiry reminder check failed:", error.message));
setInterval(remindExpiring, 60 * 60 * 1000).unref();
app.use("/api/bootstrap", async (_req, _res, next) => { await remindExpiring(); next(); });
if (!email) console.warn("Email is off until SMTP_FROM and either BREVO_API_KEY or SMTP settings are configured.");
app.use("/api/auth", passwordResetRoutes({ pool, email, secret: sessionSecret }));
app.use("/api/auth/login", rateLimit(pool, sessionSecret, [
  { kind: "login-ip", value: clientIp, maximum: 50, minutes: 15 },
  { kind: "login-email", value: req => String(req.body?.email || "").trim().toLowerCase(), maximum: 10, minutes: 15 }
]));
app.use("/api/auth/register", rateLimit(pool, sessionSecret, [
  { kind: "register-ip", value: clientIp, maximum: 10, minutes: 60 }
]));
app.use("/api/auth", signupVerification({ pool, email, secret: sessionSecret }));
app.use("/api/auth", authRoutes);
app.use("/api", requireCurrentSession(pool));
// Both ask for the current password, so someone at an unattended screen cannot keep guessing it.
app.use(["/api/state/me", "/api/account/password"], rateLimit(pool, sessionSecret, [
  { kind: "account-password", value: req => req.session.user?.id, maximum: 10, minutes: 15 }
]));
app.use("/api", clinicRoutes(pool));
app.use("/api", paymentRoutes(pool, sessionSecret, { email }));
app.use("/api", recordRoutes(pool));
app.use("/api", documentRoutes(pool));
app.use("/api", minorRoutes(pool, { email, loginUrl: process.env.APP_BASE_URL || "" }));
app.use("/api", apiRoutes);
app.use("/js", express.static(path.join(frontendDirectory, "js"), { fallthrough: false }));
app.use("/css", express.static(path.join(frontendDirectory, "css"), { fallthrough: false }));
app.use("/assets", express.static(path.join(frontendDirectory, "assets"), { fallthrough: false, maxAge: "1d" }));
serveDriveFolders(app);
app.get("/", (_req, res) => res.sendFile(path.join(frontendDirectory, "COMDX.html")));
app.get("/COMDX.html", (_req, res) => res.sendFile(path.join(frontendDirectory, "COMDX.html")));
app.get("/Draft.html", (_req, res) => res.redirect(301, "/COMDX.html"));
app.get(["/admin.html", "/staff.html", "/patients.html"], (req, res) => res.sendFile(path.join(frontendDirectory, req.path.slice(1))));

app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

app.use((error, _req, res, _next) => {
  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Request body is too large." });
  }
  if (error.code === "23505") {
    return res.status(409).json({ error: "That record already exists." });
  }
  if (error.statusCode && error.statusCode < 500) {
    return res.status(error.statusCode).json({ error: error.message });
  }
  console.error("Request failed:", error);
  res.status(500).json({ error: "The server could not complete the request." });
});

const server = app.listen(port, () => {
  console.log(`COMDX server listening on http://localhost:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
