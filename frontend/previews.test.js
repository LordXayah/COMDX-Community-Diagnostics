import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// The staff, job, announcement and package pictures shown in cards.
test("every card picture has a small preview copy", () => {
  const sources = ["frontend/js/company-content.js", "frontend/js/app/data.js"]
    .flatMap(file => fs.readFileSync(path.join(root, file), "utf8").match(/\.\.\/[^"]+\.(?:jpe?g|png)/gi) || []);
  assert.ok(sources.length > 30);
  const missing = sources.filter(source => !fs.existsSync(path.join(root, "frontend/assets/previews", `${source.slice(3)}.jpg`)));
  assert.deepEqual(missing, [], "run: powershell -File scripts/make-previews.ps1");
});
