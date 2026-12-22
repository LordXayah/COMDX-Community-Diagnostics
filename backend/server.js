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
import { paymentRoutes } from "./routes/payments.js";
import { recordRoutes } from "./routes/records.js";
import { activityLog } from "./services/activity-log.js";
import { rateLimit } from "./services/rate-limit.js";
import { createResetMailer } from "./services/reset-mailer.js";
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
      scriptSrc: ["'self'", "https://cdn.tailwindcss.com", "https://unpkg.com"],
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
app.use("/api/state/admin", requireRole("admin"), express.json({ limit: "10mb" }));
app.use("/api/state/me", requireRole("user"), express.json({ limit: "1mb" }));
app.use(express.json({ limit: "100kb" }));

app.use("/api", activityLog(pool));

const resetMailer = createResetMailer();
if (!resetMailer) console.warn("Password reset is unavailable until APP_BASE_URL and SMTP settings are configured.");
app.use("/api/auth", passwordResetRoutes({ pool, mailer: resetMailer, secret: sessionSecret }));
app.use("/api/auth/login", rateLimit(pool, sessionSecret, [
  { kind: "login-ip", value: req => req.ip, maximum: 50, minutes: 15 },
  { kind: "login-email", value: req => String(req.body?.email || "").trim().toLowerCase(), maximum: 10, minutes: 15 }
]));
app.use("/api/auth/register", rateLimit(pool, sessionSecret, [
  { kind: "register-ip", value: req => req.ip, maximum: 10, minutes: 60 }
]));
app.use("/api/auth", authRoutes);
app.use("/api", requireCurrentSession(pool));
app.use("/api", clinicRoutes(pool));
app.use("/api", paymentRoutes(pool, sessionSecret));
app.use("/api", recordRoutes(pool));
app.use("/api", apiRoutes);
app.use("/js", express.static(path.join(frontendDirectory, "js"), { fallthrough: false }));
app.get("/reset-password.html", (_req, res) => {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "X-Robots-Tag": "noindex, nofollow"
  });
  res.sendFile(path.join(frontendDirectory, "reset-password.html"));
});
app.use("/css", express.static(path.join(frontendDirectory, "css"), { fallthrough: false }));
app.use("/assets", express.static(path.join(frontendDirectory, "assets"), { fallthrough: false }));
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
