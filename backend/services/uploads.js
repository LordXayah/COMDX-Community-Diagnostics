import { createHash } from "node:crypto";
import { httpError } from "./http.js";

const signatures = {
  "image/png": buffer => buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": buffer => buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  "application/pdf": buffer => buffer.subarray(0, 5).toString("latin1") === "%PDF-"
};

export function cleanFileName(name) {
  return String(name || "file").replace(/[^\w. -]/g, "_").slice(-100) || "file";
}

// Accepts a base64 data URL and checks that the bytes really are the declared type.
export function parseUpload(upload, { types = Object.keys(signatures), maxBytes, label = "File" }) {
  const match = /^data:([\w.+/-]*);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(upload?.dataUrl || ""));
  if (!match) throw httpError(400, `${label} is required.`);
  const [, mime, encoded] = match;
  const data = Buffer.from(encoded, "base64");
  if (!data.length || data.length > maxBytes) {
    throw httpError(400, `${label} must be ${Math.floor(maxBytes / 1024 / 1024)} MB or smaller.`);
  }
  if (types && (!types.includes(mime) || !signatures[mime]?.(data))) {
    throw httpError(400, `${label} must be a PNG, JPG or PDF file.`);
  }
  return {
    name: cleanFileName(upload.name),
    mime: mime || "application/octet-stream",
    data,
    sha256: createHash("sha256").update(data).digest("hex")
  };
}

// Images may be shown in the page; everything else is downloaded. Nothing is allowed to run script.
export function sendFile(res, { name, mime, data }, { download = false } = {}) {
  const image = mime === "image/png" || mime === "image/jpeg";
  res.set({
    "Content-Type": image || mime === "application/pdf" ? mime : "application/octet-stream",
    "Content-Disposition": `${image && !download ? "inline" : "attachment"}; filename="${cleanFileName(name)}"`,
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store"
  });
  res.send(data);
}
