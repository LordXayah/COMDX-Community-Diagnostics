export const branchIds = new Set(["baguio", "la-trinidad", "cavite", "la-union", "pampanga"]);
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Names are shown to staff and admins, so markup characters are never accepted.
export function isPlainText(value) {
  return !/[<>\u0000-\u001f\u007f]/.test(value);
}

// bcrypt ignores everything after 72 bytes.
export function isAcceptablePassword(password) {
  return password.length >= 8 && Buffer.byteLength(password, "utf8") <= 72;
}
export const passwordRule = "Choose a password with at least 8 characters and at most 72 UTF-8 bytes.";
