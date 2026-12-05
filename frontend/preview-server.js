import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PREVIEW_PORT || 4173);

app.post("/api/auth/logout", (_req, res) => res.status(204).end());
app.use("/api", (_req, res) => {
  res.status(503).json({
    error: "Preview mode has no database. Configure PostgreSQL and run npm start to use this feature."
  });
});
app.use(express.static(currentDirectory, { index: false }));
app.get("/", (_req, res) => res.sendFile(path.join(currentDirectory, "COMDX.html")));
app.get("/Draft.html", (_req, res) => res.redirect(301, "/COMDX.html"));
app.use((_req, res) => res.status(404).send("Page not found."));

app.listen(port, "127.0.0.1", () => {
  console.log(`COMDX preview available at http://localhost:${port}`);
});
