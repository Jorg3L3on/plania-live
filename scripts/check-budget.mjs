#!/usr/bin/env node
/**
 * JavaScript budget, run after `next build` (`pnpm budget`). Prints, for every app route, the gzipped client JS it
 * loads first and how much of that is the framework runtime (React and Next: about 131 kB, the same on every page,
 * and not Light's to shrink). The budget is on the rest, Light's own code: 40 kB on the home route `/`, 60 kB on
 * any route. It fails when either is passed.
 *
 * What "loads first" means for this Next 16 / Turbopack build output:
 *   - `.next/build-manifest.json` → `rootMainFiles`: the runtime every App Router page loads.
 *   - `.next/server/app/<route>/page_client-reference-manifest.js` → `entryJSFiles`: the client chunks of the
 *     route's layouts, boundaries (error, not-found) and page, which Next adds as <script> tags to the HTML.
 *   - `polyfillFiles` are `nomodule` (legacy browsers only) and are not counted.
 * Chunks loaded later (next/dynamic, other routes on navigation) are not counted. The manifests are build output of
 * this project, evaluated in a bare `vm` context only to read the object they assign.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";

const HOME_OWN_KB = 40;
const ANY_OWN_KB = 60;
const ROUTE = "/";
const NEXT = join(process.cwd(), ".next");

function fail(message) {
  console.error(`budget: ${message}`);
  process.exit(1);
}

if (!existsSync(join(NEXT, "build-manifest.json"))) fail("no .next/build-manifest.json: run `pnpm build` first.");

const buildManifest = JSON.parse(readFileSync(join(NEXT, "build-manifest.json"), "utf8"));
const rootMain = buildManifest.rootMainFiles ?? [];

/** All `page_client-reference-manifest.js` under .next/server/app. */
function findManifests(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...findManifests(full));
    else if (name === "page_client-reference-manifest.js") out.push(full);
  }
  return out;
}

/** `/_next/static/chunks/x.js` or `static/chunks/x.js` → path on disk. */
function toDisk(file) {
  const rel = file.replace(/^\/?_next\//, "").replace(/^\//, "");
  return join(NEXT, rel);
}

const sizes = new Map();
function gzipBytes(file) {
  if (!sizes.has(file)) {
    const disk = toDisk(file);
    if (!existsSync(disk)) fail(`chunk listed in a manifest is missing on disk: ${file}`);
    sizes.set(file, gzipSync(readFileSync(disk), { level: 9 }).length);
  }
  return sizes.get(file);
}

const appDir = join(NEXT, "server", "app");
if (!existsSync(appDir)) fail("no .next/server/app: is this an App Router build?");

const rows = [];
for (const manifestPath of findManifests(appDir)) {
  const sandbox = { globalThis: {} };
  sandbox.globalThis = sandbox;
  runInNewContext(readFileSync(manifestPath, "utf8"), sandbox, { timeout: 1000 });
  for (const [page, manifest] of Object.entries(sandbox.__RSC_MANIFEST ?? {})) {
    const route = page.replace(/\/page$/, "") || "/";
    if (route.startsWith("/_")) continue;
    const entries = Object.values(manifest.entryJSFiles ?? {}).flat();
    const files = [...new Set([...rootMain, ...entries.filter((f) => /\.js$/.test(f) && /static\/chunks\//.test(f))])].map(
      (f) => f.replace(/^\/_next\//, ""),
    );
    const unique = [...new Set(files)];
    const bytes = unique.reduce((n, f) => n + gzipBytes(f), 0);
    const framework = rootMain.map((f) => f.replace(/^\/_next\//, "")).reduce((n, f) => n + gzipBytes(f), 0);
    rows.push({
      route,
      files: unique.length,
      kb: bytes / 1024,
      frameworkKb: framework / 1024,
      from: relative(NEXT, manifestPath).split(sep).join("/"),
    });
  }
}

if (rows.length === 0) fail("found no page_client-reference-manifest.js: the build layout changed; update this script.");
rows.sort((a, b) => a.route.localeCompare(b.route));

const width = Math.max(5, ...rows.map((r) => r.route.length));
console.log(`${"route".padEnd(width)}  chunks  first-load JS (gzip)  framework runtime  Light's own`);
for (const r of rows) {
  const own = r.kb - r.frameworkKb;
  const limit = r.route === ROUTE ? HOME_OWN_KB : ANY_OWN_KB;
  console.log(
    `${r.route.padEnd(width)}  ${String(r.files).padStart(6)}  ${r.kb.toFixed(1).padStart(17)} kB  ${r.frameworkKb.toFixed(1).padStart(14)} kB  ${own.toFixed(1).padStart(8)} kB${own > limit ? `  over ${limit} kB` : ""}`,
  );
}

const home = rows.find((r) => r.route === ROUTE);
if (!home) fail(`no manifest for ${ROUTE}`);
const over = rows.filter((r) => r.kb - r.frameworkKb > (r.route === ROUTE ? HOME_OWN_KB : ANY_OWN_KB));
if (over.length > 0) {
  fail(`over budget (${HOME_OWN_KB} kB of own JS on ${ROUTE}, ${ANY_OWN_KB} kB elsewhere): ${over.map((r) => `${r.route} ${(r.kb - r.frameworkKb).toFixed(1)} kB`).join(", ")}.`);
}
console.log(`budget: ${ROUTE} loads ${(home.kb - home.frameworkKb).toFixed(1)} kB of its own JS (limit ${HOME_OWN_KB} kB), ${home.kb.toFixed(1)} kB with the framework.`);
