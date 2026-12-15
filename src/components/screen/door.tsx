import type { ReactNode } from "react";

/** The frame of the pages that stand outside the screen: sign-in, consent, errors. The name, a card, nothing else. */
export function Door({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="cor">
      <div className="cor-aura" aria-hidden />
      <main className="lt-center">
        <div className="lt-door lt-rise">
          <p className="cor-head-name" style={{ minHeight: 0 }}>
            Plania <span>Light</span>
          </p>
          {label && <p className="cor-label">{label}</p>}
          {children}
        </div>
      </main>
    </div>
  );
}
