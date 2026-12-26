import { readFileSync } from "node:fs";
import vm from "node:vm";

// The browser's price list is the single source, so the page and the booking always agree.
const source = readFileSync(new URL("../../frontend/js/service-provider-catalog.js", import.meta.url), "utf8");
export const serviceOffers = vm.runInNewContext(`${source}\n;ServiceOffers`, {});
