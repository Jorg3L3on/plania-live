"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A native modal dialog: a sheet from the bottom on a phone, a centred card elsewhere. The browser keeps the focus
 *  inside, closes it on Escape and gives the focus back. */
export function Sheet({ open, onClose, labelledBy, wide = false, children }: { open: boolean; onClose: () => void; labelledBy: string; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`lt-sheet${wide ? " wide" : ""}`}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && <div className="lt-sheet-in">{children}</div>}
    </dialog>
  );
}
