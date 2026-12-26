import express from "express";
import { fileURLToPath } from "node:url";

// The client's Google Drive folders, kept under their Drive names at the top of the project.
export const driveFolders = [
  "2027 COMDX ANNOUNCEMENTS AND ADVISORIES",
  "2027 COMDX PHARMACY",
  "2027 JOB OPPORTUNITY",
  "2027 NORTH JUICERY PRODUCTS",
  "2027 PACKAGE TESTS",
  "SERVICE PARTNERS AND PROVIDERS",
  "UPDATED STAFF DIRECTORY 2027"
];

// Only pictures are public: anything else in these folders (such as the staff spreadsheet) is not served.
export function serveDriveFolders(app) {
  for (const folder of driveFolders) {
    const files = express.static(fileURLToPath(new URL(`../${folder}`, import.meta.url)), { index: false, redirect: false, maxAge: "1d" });
    app.use(encodeURI(`/${folder}`), (req, res, next) => /\.(jpe?g|png)$/i.test(req.path) ? files(req, res, next) : next());
  }
}
