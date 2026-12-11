// The service worker's precache list must name every shipped file, or that file is missing offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const www = fileURLToPath(new URL("../www", import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [relative(www, p).replaceAll("\\", "/")];
  });
}

test("sw.js precaches every file in www", () => {
  const src = readFileSync(join(www, "sw.js"), "utf8");
  const listed = JSON.parse(src.slice(src.indexOf("["), src.indexOf("];") + 1));
  const files = walk(www).filter((f) => f !== "sw.js").sort();
  assert.deepEqual(listed.filter((f) => f !== "./").sort(), files);
});
