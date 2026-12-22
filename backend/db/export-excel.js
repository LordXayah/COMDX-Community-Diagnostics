// Makes a fresh backup, then an Excel copy of it in backups/ with one sheet per table.
// Passwords and uploaded files are left out. The database is only read once, by the backup.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const here = path.dirname(fileURLToPath(import.meta.url));
const directory = path.resolve(here, "../../backups");

function findPgRestore() {
  if (process.env.PG_DUMP) return process.env.PG_DUMP.replace(/pg_dump(\.exe)?$/i, "pg_restore$1");
  const base = "C:/Program Files/PostgreSQL";
  if (process.platform === "win32" && existsSync(base)) {
    const versions = readdirSync(base).sort((a, b) => Number(b) - Number(a));
    const found = versions.map(version => `${base}/${version}/bin/pg_restore.exe`).find(existsSync);
    if (found) return found;
  }
  return "pg_restore";
}

try {
  execFileSync(process.execPath, [path.join(here, "backup.js")], { stdio: "inherit" });
} catch {
  process.exit(1); // backup.js has already explained what went wrong.
}
// File names carry the date and time, so the last one is the backup just made.
const latest = readdirSync(directory).filter(name => /^comdx-.*\.dump$/.test(name)).sort().at(-1);
const dump = path.join(directory, latest);
const out = dump.replace(/\.dump$/, ".xlsx");
const sql = execFileSync(findPgRestore(), ["--data-only", "-f", "-", dump], { maxBuffer: 1 << 29 }).toString("utf8");

const sheets = { users: "Accounts", payment_requests: "Payment requests", transactions: "Transactions", appointments: "Appointments",
  subscriptions: "Subscriptions", renewals: "Renewals", referrals: "Referrals", redemption_claims: "Reward claims",
  clinic_messages: "Messages", notifications: "Notifications", calendar_events: "Calendar", branches: "Branches",
  packages: "Packages", services: "Services", medicines: "Medicines", activity_log: "Activity history", archived_records: "Deleted items", audit_events: "Audit events" };
const hidden = new Set(["password_hash", "auth_version", "proof_data", "proof_sha256", "qr_image"]);
const escapes = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };
const decode = v => v === "\\N" ? "" : v.replace(/\\(.)/g, (_, c) => escapes[c] ?? c);

const tables = {};
const lines = sql.split("\n").map(l => l.replace(/\r$/, ""));
for (let i = 0; i < lines.length; i++) {
  const m = lines[i].match(/^COPY (?:"?\w+"?\.)?"?(\w+)"? \((.*)\) FROM stdin;$/);
  if (!m) continue;
  const columns = m[2].split(", ").map(c => c.replaceAll('"', ""));
  const rows = [];
  for (i++; lines[i] !== "\\."; i++) rows.push(lines[i].split("\t").map(decode));
  tables[m[1]] = { columns, rows };
}

const xml = s => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const column = n => (n >= 26 ? column(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + n % 26);
const cell = (value, ref, style) => /^(0|-?[1-9]\d{0,11})(\.\d+)?$/.test(value)
  ? `<c r="${ref}"><v>${value}</v></c>`
  : `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value.slice(0, 32000))}</t></is></c>`;

const used = Object.entries(sheets).filter(([table]) => tables[table]);
const files = {};
used.forEach(([table, title], index) => {
  const { columns, rows } = tables[table];
  const keep = columns.map((name, i) => [name, i]).filter(([name]) => !hidden.has(name));
  const all = [keep.map(([name]) => name.replaceAll("_", " ")), ...rows.map(row => keep.map(([, i]) => row[i]))];
  const last = column(keep.length - 1) + all.length;
  files[`xl/worksheets/sheet${index + 1}.xml`] = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15" defaultColWidth="22"/><sheetData>${
    all.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, column(c) + (r + 1), r ? "" : ' s="1"')).join("")}</row>`).join("")
  }</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
});

const ns = "http://schemas.openxmlformats.org", type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
files["[Content_Types].xml"] = `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${used.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}</Types>`;
files["_rels/.rels"] = `<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
files["xl/workbook.xml"] = `<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets>${used.map(([, t], i) => `<sheet name="${t}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
files["xl/_rels/workbook.xml.rels"] = `<Relationships xmlns="${ns}/package/2006/relationships">${used.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${used.length + 1}" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
files["xl/styles.xml"] = `<styleSheet xmlns="${ns}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`;

const parts = [], entries = [];
let offset = 0;
for (const [name, text] of Object.entries(files)) {
  const raw = Buffer.from(text), data = zlib.deflateRawSync(raw), n = Buffer.from(name), crc = zlib.crc32(raw);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt16LE(33, 12);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); local.copy(central, 6, 4, 30); central.writeUInt32LE(offset, 42);
  parts.push(local, n, data); entries.push(central, n);
  offset += 30 + n.length + data.length;
}
const size = entries.reduce((sum, b) => sum + b.length, 0), end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10);
end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
writeFileSync(out, Buffer.concat([...parts, ...entries, end]));
console.log(`Excel file saved: ${out}`);
