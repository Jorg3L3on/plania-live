import { cn } from "@/lib/utils";

/**
 * A project's monogram tile: its first letter on an accent tint (`.cor-logo` in light.css). Light gets no logos in the
 * snapshot, so every project wears its monogram. `tone` «amber» when the project waits on the owner, «quiet» when it is
 * paused; `size` «md» is the smaller tile (palette, project header).
 */
export function Logo({ title, size, tone }: { slug?: string; title: string; size?: "md"; tone?: "amber" | "quiet" }) {
  const letter = title.trim().slice(0, 1).toUpperCase() || "?";
  return (
    <span className={cn("cor-logo", size, tone)} aria-hidden>
      {letter}
    </span>
  );
}
