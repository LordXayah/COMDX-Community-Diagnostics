import { readFileSync } from "node:fs";
import vm from "node:vm";

// The browser's product list is the single source of prices. Hidden products are not in it, so they cannot be bought.
const context = { window: {} };
vm.runInNewContext(readFileSync(new URL("../../frontend/js/product-catalog.js", import.meta.url), "utf8"), context);
export const products = context.window.ComdxProducts.flatMap(group => group.items);
