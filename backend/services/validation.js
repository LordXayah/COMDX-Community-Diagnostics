export const branchIds = new Set(["baguio", "la-trinidad", "cavite", "la-union", "pampanga"]);
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Names are shown to staff and admins, so markup characters are never accepted.
export function isPlainText(value) {
  return !/[<>\u0000-\u001f\u007f]/.test(value);
}

// Rejects dates that do not exist, such as 2026-02-31, which would otherwise roll into the next month.
export function isCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

// Sign-up takes the username from the email address, so two people can easily ask for the same one.
export async function availableUsername(db, wanted) {
  let username = wanted;
  for (let number = 2; number < 1000; number++) {
    const taken = await db.query("SELECT 1 FROM users WHERE username = $1", [username]);
    if (!taken.rows.length) return username;
    username = `${wanted.slice(0, 76)}-${number}`;
  }
  return username;
}

// bcrypt ignores everything after 72 bytes.
export function isAcceptablePassword(password) {
  return password.length >= 8 && Buffer.byteLength(password, "utf8") <= 72;
}
export const passwordRule = "Choose a password with at least 8 characters and at most 72 UTF-8 bytes.";
