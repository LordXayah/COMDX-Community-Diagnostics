export const demoAccounts = {
  subscriber: "juan.delacruz@comdx.ph",
  staff: "clara.staff@comdx.ph",
  admin: "admin@comdx.ph"
};

export function demoAuthEnabled() {
  return process.env.NODE_ENV !== "production" && process.env.ENABLE_DEMO_AUTH === "true";
}
