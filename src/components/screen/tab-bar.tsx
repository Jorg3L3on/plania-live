"use client";

import Link from "next/link";
import { PlusIcon } from "./icons";
import { useCompose } from "./palette";

const PLACES = [
  { place: "corriente", href: "/", label: "Corriente" },
  { place: "ideas", href: "/ideas", label: "Ideas" },
  { place: "salud", href: "/salud", label: "Salud" },
] as const;

/**
 * The phone's frame: a floating glass pill under the thumb with the three places and «+» for an idea. Hidden from
 * 768 px up, where the header has them.
 */
export function TabBar({ active }: { active?: "corriente" | "ideas" | "salud" }) {
  const compose = useCompose();
  return (
    <nav className="lt-tabbar" aria-label="Secciones">
      {PLACES.map((p) => (
        <Link key={p.place} href={p.href} className="cor-tab" aria-current={active === p.place ? "page" : undefined}>
          {p.label}
        </Link>
      ))}
      <button type="button" className="cor-btn primary icon" aria-label="Dejar una idea" onClick={compose}>
        <PlusIcon size={18} />
      </button>
    </nav>
  );
}
