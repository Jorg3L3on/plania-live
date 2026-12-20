// One-off: writes Light's icons to public/icons and src/app/favicon.ico from Plania's mark (see below).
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

// Plania's own mark, the same geometry and colours as Plania's ui/public/favicon.svg: four white bars that draw a «P»
// on a blue-to-violet gradient. Light wears Plania's icon so both read as one app on the home screen.
const AMBER = "#ffb454"; // light.css --amber: only for what waits on the owner
const BG = "#0a1022"; // light.css --bg-base, behind anything transparent

const defs = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B6CFF"/><stop offset="1" stop-color="#9B3BE0"/></linearGradient>`;

/** The four bars in Plania's 100×100 box, white, scaled by .68 about the box like Plania does (24–76 on both axes). */
const bars = (fill = "#fff") =>
  `<g transform="translate(16 16) scale(.68)" fill="${fill}">` +
  `<rect x="14" y="12" width="16" height="76" rx="8"/><rect x="36" y="12" width="40" height="14" rx="7"/>` +
  `<rect x="50" y="31" width="38" height="14" rx="7"/><rect x="36" y="50" width="40" height="14" rx="7"/></g>`;

const svg = (body, d = defs) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>${d}</defs>${body}</svg>\n`;

/** App icon, full bleed: the systems round the corners themselves. The bars reach ~37 from the centre, inside the
 * 40 radius a maskable icon must keep clear, so the same image serves both purposes, as in Plania. */
const square = () => svg(`<rect width="100" height="100" fill="url(#g)"/>${bars()}`);

// Favicon and SVG app icon: Plania's favicon as it is (rounded square, rx 22).
const tab = (extra = "") => svg(`<rect width="100" height="100" rx="22" fill="url(#g)"/>${bars()}${extra}`);
// The same, with the amber «te toca» dot top-right, ringed in the floor colour.
const iconWaiting = tab(`<circle cx="82" cy="18" r="15" fill="${AMBER}" stroke="${BG}" stroke-width="6"/>`);

// Android notification badge: the bars alone, white on transparent; the system tints them.
const badge = svg(`<g transform="translate(50 50) scale(1.25) translate(-50 -50)">${bars()}</g>`, "");

writeFileSync(join(out, "icon.svg"), tab());
writeFileSync(join(out, "icon-waiting.svg"), iconWaiting);

const png = (src, size, name) => {
  let img = sharp(Buffer.from(src), { density: Math.ceil((72 * size) / 100) * 2 }).resize(size, size);
  // App icons get no transparency (iOS shows it black); the badge must keep it.
  if (!name.startsWith("badge")) img = img.flatten({ background: BG });
  return img.png({ compressionLevel: 9 }).toFile(join(out, name));
};

await Promise.all([
  png(square(), 192, "icon-192.png"),
  png(square(), 512, "icon-512.png"),
  png(square(), 512, "icon-maskable-512.png"),
  // iOS rounds the corners itself and wants no transparency.
  png(square(), 180, "apple-touch-icon.png"),
  png(badge, 96, "badge-96.png"),
]);

// src/app/favicon.ico, for whatever asks for /favicon.ico: the tab icon at 16, 32 and 48 px. An ICO may hold PNGs as
// they are: a 6-byte header, a 16-byte entry per image, then the images.
const sizes = [16, 32, 48];
const images = await Promise.all(
  sizes.map((s) => sharp(Buffer.from(tab()), { density: Math.ceil((72 * s) / 100) * 4 }).resize(s, s).png().toBuffer()),
);
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s, e);
  head.writeUInt8(s, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(images[i].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
writeFileSync(join(root, "src", "app", "favicon.ico"), Buffer.concat([head, ...images]));

console.log("icons written to public/icons and src/app/favicon.ico");
