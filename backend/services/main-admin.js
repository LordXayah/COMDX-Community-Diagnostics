import { httpError } from "./http.js";

// One Main Admin for the developer and one for the owner.
export const MAX_MAIN_ADMINS = 2;

// Call inside a transaction before creating or reactivating a Main Admin.
export async function assertMainAdminSlot(client) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('comdx-main-admin'))");
  const result = await client.query(
    "SELECT count(*)::int AS count FROM users WHERE role = 'admin' AND admin_level = 'main' AND status = 'Active'"
  );
  if ((result.rows[0]?.count || 0) >= MAX_MAIN_ADMINS) {
    throw httpError(409, `Only ${MAX_MAIN_ADMINS} Main Admins are allowed. Deactivate one first, or create a Secondary Admin.`);
  }
}
