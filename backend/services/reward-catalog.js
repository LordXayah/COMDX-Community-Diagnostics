import { readFileSync } from "node:fs";

export const rewardServices = JSON.parse(readFileSync(
  new URL("../../frontend/js/reward-services.json", import.meta.url), "utf8"
));
