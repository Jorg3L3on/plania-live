"use client";

import Link from "next/link";
import { HealthIcon, IdeaIcon, PlusIcon, StreamIcon } from "./icons";
import { useCompose } from "./palette";

/** The phone's frame: the three places and «Idea» under the thumb. Hidden from 768 px up, where the header has them. */
export function TabBar({ active }: { active?: "corriente" | "ideas" | "salud" }) {
  const compose = useCompose();
  return (
    <nav className="lt-tabbar" aria-label="Secciones">
      <Link href="/" aria-current={active === "corriente" ? "page" : undefined}>
        <StreamIcon size={20} />
        Corriente
      </Link>
      <Link href="/ideas" aria-current={active === "ideas" ? "page" : undefined}>
        <IdeaIcon size={20} />
        Ideas
      </Link>
      <button type="button" className="idea" onClick={compose}>
        <span>
          <PlusIcon size={18} />
        </span>
        Idea
      </button>
      <Link href="/salud" aria-current={active === "salud" ? "page" : undefined}>
        <HealthIcon size={20} />
        Salud
      </Link>
    </nav>
  );
}
