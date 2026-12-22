"use client";

import { useEffect, useState } from "react";
import type { Card } from "@/contract/light-contract";

export type Photo = Card["photos"][number];

const RETRY_MS = 8_000;
const RETRIES = 10;

/**
 * A photo of a card, from Light's own door. Photos arrive just after the card that names them, so one that is not there
 * yet says so and is asked for again. `full` shows it whole; otherwise it is a thumbnail set on the part that changed.
 */
export function CardPhoto({ photo, full = false }: { photo: Photo; full?: boolean }) {
  const [tries, setTries] = useState(0);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!missing || tries >= RETRIES) return;
    const timer = setTimeout(() => {
      setMissing(false);
      setTries(tries + 1);
    }, RETRY_MS);
    return () => clearTimeout(timer);
  }, [missing, tries]);

  const part = photo.part;
  const at = part && !full ? { objectPosition: `${pct(part.x + part.w / 2)} ${pct(part.y + part.h / 2)}` } : undefined;
  if (missing) {
    return (
      <span className={`lt-photo ${photo.viewport} wait`}>
        <span className="lt-cap">{tries >= RETRIES ? "La foto no llegó" : "La foto viene en camino…"}</span>
      </span>
    );
  }
  return (
    // The owner's private photo, already sized by Plania: the image optimizer must not keep a copy.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`lt-photo ${photo.viewport}${full ? " full" : ""}`}
      src={`/api/photo/${photo.id}${tries ? `?n=${tries}` : ""}`}
      alt={`${photo.label}, en ${photo.viewport === "phone" ? "teléfono" : "escritorio"}${photo.old ? " (antes)" : ""}`}
      width={photo.w}
      height={photo.h}
      loading={full ? "eager" : "lazy"}
      decoding="async"
      style={at}
      // It may have failed before React was listening.
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setMissing(true);
      }}
      onError={() => setMissing(true)}
    />
  );
}

const pct = (n: number) => `${Math.round(Math.min(1, Math.max(0, n)) * 100)}%`;
