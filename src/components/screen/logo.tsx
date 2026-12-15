import { cn } from "@/lib/utils";

// Plania's monogram tile (plania/ui/src/components/plania-mark.tsx): the project's first letter in a rounded frame,
// in a colour pair taken from its slug. Light gets no logos in the snapshot, so every project wears its monogram.
const ACCENTS: [string, string][] = [
  ["#ff5fa2", "#ffb347"],
  ["#3ddc97", "#5ec8ff"],
  ["#ffb347", "#ff6b8a"],
  ["#b094ff", "#5ec8ff"],
  ["#5ec8ff", "#3ddc97"],
  ["#ff6b8a", "#b094ff"],
];

export function accentOf(slug: string): [string, string] {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

export function Logo({ slug, title, size }: { slug: string; title: string; size?: "md" }) {
  const [from, to] = slug === "plania" ? ["#a58bff", "#7c5cff"] : accentOf(slug);
  const letter = title.trim().slice(0, 1).toUpperCase() || "?";
  const id = `logo-${slug}`;
  return (
    <svg viewBox="0 0 100 100" className={cn("cor-logo", size)} aria-hidden>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
        <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
          <rect x="8" y="8" width="84" height="84" rx="24" fill="none" stroke="#fff" strokeWidth="9" />
          <text x="50" y="71" textAnchor="middle" fontFamily="var(--font-geist-sans), sans-serif" fontWeight="800" fontSize="58" fill="#fff">
            {letter}
          </text>
        </mask>
      </defs>
      <rect width="100" height="100" fill={`url(#${id}-g)`} mask={`url(#${id}-m)`} />
    </svg>
  );
}
