// All branches are in the Philippines, which is UTC+8 with no daylight saving.
export const TIME_ZONE = "Asia/Manila";
const OFFSET_MS = 8 * 60 * 60 * 1000;

export function manilaDate(date = new Date()) {
  return new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function parseManila(date, time = "00:00") {
  return new Date(`${date}T${time}:00+08:00`);
}

export function startOfPeriod(period, now = new Date()) {
  const today = manilaDate(now);
  if (period === "daily") return parseManila(today);
  if (period === "monthly") return parseManila(`${today.slice(0, 7)}-01`);
  if (period === "weekly") {
    const daysSinceMonday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    return new Date(parseManila(today).getTime() - daysSinceMonday * 24 * 60 * 60 * 1000);
  }
  return null;
}
