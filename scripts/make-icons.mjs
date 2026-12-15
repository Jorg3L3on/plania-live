// One-off: writes Light's icons to public/icons from Plania's monogram (the frame of `Logo` in
// src/components/screen/logo.tsx, with the «P» drawn as a path so no font is needed).
// Run with `node scripts/make-icons.mjs`. Uses the `sharp` that Next already installs.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "icons");
mkdirSync(out, { recursive: true });

function loadSharp() {
  const require = createRequire(import.meta.url);
  try {
    return require("sharp");
  } catch {
    const pnpm = join(root, "node_modules", ".pnpm");
    const dir = readdirSync(pnpm).find((d) => d.startsWith("sharp@"));
    if (!dir) throw new Error("sharp not found under node_modules/.pnpm");
    return require(join(pnpm, dir, "node_modules", "sharp"));
  }
}
const sharp = loadSharp();

const BG = "#050507";
const AMBER = "#ffb454";
// Same geometry as P_PATH in src/components/salud/app.tsx.
const P = "M34 30H52.5C62 30 67.5 35.6 67.5 44S62 58 52.5 58H46.5V71H34ZM46.5 39.5V48.5H51.5C54.6 48.5 56 46.8 56 44S54.6 39.5 51.5 39.5Z";

const gradient = `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="100"><stop offset="0" stop-color="#a58bff"/><stop offset="1" stop-color="#7c5cff"/></linearGradient>`;

/** The mark in a 100×100 box: the frame's inside on the page ground, frame and P in the gradient. */
const mark = (paint = "url(#g)", inside = BG) =>
  `${inside ? `<rect x="8" y="8" width="84" height="84" rx="24" fill="${inside}"/>` : ""}` +
  `<rect x="8" y="8" width="84" height="84" rx="24" fill="none" stroke="${paint}" stroke-width="9"/>` +
  `<path fill-rule="evenodd" fill="${paint}" d="${P}"/>`;

const svg = (body, defs = gradient) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${defs}</defs>${body}</svg>\n`;

// Favicon and SVG app icon.
const icon = svg(mark());
// Same, with the amber «te toca» dot top-right, ringed in the ground colour.
const iconWaiting = svg(`${mark()}<circle cx="80" cy="20" r="15" fill="${AMBER}" stroke="${BG}" stroke-width="7"/>`);

/** Full-bleed square on the ground with the mark scaled to `share` of the side, centred. */
const square = (share) => {
  const s = 100 * share;
  const o = (100 - s) / 2;
  return svg(`<rect width="100" height="100" fill="${BG}"/><g transform="translate(${o} ${o}) scale(${share})">${mark()}</g>`);
};

// Android notification badge: white on transparent, the system tints it.
const badge = svg(mark("#fff", null), "");

writeFileSync(join(out, "icon.svg"), icon);
writeFileSync(join(out, "icon-waiting.svg"), iconWaiting);

const png = (src, size, name) =>
  sharp(Buffer.from(src), { density: Math.ceil((72 * size) / 100) * 2 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(join(out, name));

await Promise.all([
  png(square(0.84), 192, "icon-192.png"),
  png(square(0.84), 512, "icon-512.png"),
  // Maskable: everything inside the central 80% circle. The frame's farthest point sits at ~0.54 of the mark's
  // side from the centre, so a 64% mark stays at ~35% of the icon, well inside the 40% radius.
  png(square(0.64), 512, "icon-maskable-512.png"),
  // iOS rounds the corners itself and wants no transparency.
  png(square(0.8), 180, "apple-touch-icon.png"),
  png(badge, 96, "badge-96.png"),
]);

console.log("icons written to public/icons");
