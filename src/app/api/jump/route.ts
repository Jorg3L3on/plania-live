import { readHome } from "@/server/screen-data";
import { getViewer } from "@/server/viewer";

const NO_STORE = { "cache-control": "private, no-store" };

export type JumpItem = { label: string; key?: string; hint: string; href: string };

/** What the palette can jump to: every project and every open initiative, from the cached snapshot. Owner only. */
export async function GET() {
  const viewer = await getViewer();
  if (viewer.access !== "owner") return Response.json({ ok: false, error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const { projects } = await readHome();
  const items: JumpItem[] = [];
  for (const p of projects) {
    const n = p.data.te_toca.count;
    const paused = p.paused || p.data.rail.paused;
    items.push({
      label: p.title,
      hint: n > 0 ? (n === 1 ? "1 te espera" : `${n} te esperan`) : paused ? "en pausa" : "proyecto",
      href: `/p/${p.slug}`,
    });
  }
  for (const p of projects) {
    for (const i of p.data.initiatives) items.push({ label: i.title, key: i.key, hint: `iniciativa · ${p.title}`, href: `/p/${p.slug}#${i.key}` });
    for (const i of p.data.ideas) items.push({ label: i.title, key: i.key, hint: `idea · ${p.title}`, href: `/p/${p.slug}#ideas` });
  }
  return Response.json({ items }, { headers: NO_STORE });
}
