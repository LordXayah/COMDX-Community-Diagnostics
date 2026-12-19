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
import { createResetMailer } from "./services/reset-mailer.js";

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
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: false, limit: "10mb" }));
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

const resetMailer = createResetMailer();
if (!resetMailer) console.warn("Password reset is unavailable until APP_BASE_URL and SMTP settings are configured.");
app.use("/api/auth", passwordResetRoutes({ pool, mailer: resetMailer, secret: sessionSecret }));
app.use("/api/auth", authRoutes);
app.use("/api", requireCurrentSession(pool));
app.use("/api", clinicRoutes(pool));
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
app.use(express.static(frontendDirectory, { index: false }));
app.get("/", (_req, res) => res.sendFile(path.join(frontendDirectory, "COMDX.html")));
app.get("/COMDX.html", (_req, res) => res.sendFile(path.join(frontendDirectory, "COMDX.html")));
app.get("/Draft.html", (_req, res) => res.redirect(301, "/COMDX.html"));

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
