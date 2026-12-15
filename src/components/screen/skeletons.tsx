import type { CSSProperties } from "react";
import { Shell, type Place } from "./shell";

// What each page shows while its data loads: the real header (it needs no data) over the page's own shapes, so
// nothing jumps when the content lands. Decorative, hidden from assistive tech, with one polite «Cargando».

const box = (style: CSSProperties, className = "lt-sk") => <div className={className} style={style} />;

function Frame({ active, children }: { active?: Place; children: React.ReactNode }) {
  return (
    <Shell active={active} wide>
      <p className="lt-sr" role="status">
        Cargando…
      </p>
      <div aria-hidden className="flex flex-1 flex-col">
        {children}
      </div>
    </Shell>
  );
}

export function HomeSkeleton() {
  return (
    <Frame active="corriente">
      <div className="lt-hero">
        <div className="lt-hero-main">
          {box({ width: 140 }, "lt-sk line")}
          {box({ height: 52, width: "min(520px, 80%)" })}
          {box({ height: 52, width: "min(380px, 60%)" })}
        </div>
        <div className="lt-tiles">
          {[0, 1, 2].map((n) => (
            <div key={n} className="lt-tile">
              {box({ height: 78, background: "none", animation: "none" })}
            </div>
          ))}
        </div>
      </div>
      <div className="lt-main">
        <div className="lt-col">
          <div>
            {box({ height: 34, borderRadius: 0, background: "none", animation: "none", borderTop: "1px solid var(--cor-line)", borderBottom: "1px solid var(--cor-line)" })}
            {[0, 1, 2].map((n) => (
              <div key={n} className="cor-lane items-center gap-3">
                {box({ width: 30, height: 30, flex: "none" })}
                <div className="flex w-[160px] flex-none flex-col gap-2">
                  {box({ width: 90 }, "lt-sk line")}
                  {box({ width: 130 }, "lt-sk line")}
                </div>
                {box({ flex: 1, height: 2, borderRadius: 1 })}
              </div>
            ))}
          </div>
          <div className="lt-pair">
            {box({ height: 160, borderRadius: 14 })}
            {box({ height: 160, borderRadius: 14 })}
          </div>
        </div>
        <div className="lt-aside">
          {box({ height: 150, borderRadius: 14 })}
          {box({ height: 96, borderRadius: 14 })}
          {[0, 1, 2, 3].map((n) => (
            <div key={n}>{box({ width: `${88 - n * 9}%`, margin: "9px 8px" }, "lt-sk line")}</div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

export function ProjectSkeleton() {
  return (
    <Frame>
      <div className="flex items-center gap-4 border-b border-[var(--cor-line)] px-[var(--lt-pad)] py-4">
        {box({ width: 26, height: 26 })}
        {box({ width: 160 }, "lt-sk line")}
      </div>
      <div className="lt-main pt-6">
        <div className="lt-col">
          {box({ height: "min(520px, 56vh)", borderRadius: 18 })}
          <div className="lt-pair">
            {box({ height: 140, borderRadius: 14 })}
            {box({ height: 140, borderRadius: 14 })}
          </div>
        </div>
        <div className="lt-aside">
          {box({ height: 140, borderRadius: 14 })}
          {box({ height: 110, borderRadius: 14 })}
          {box({ height: 110, borderRadius: 14 })}
        </div>
      </div>
    </Frame>
  );
}

export function ListSkeleton({ active }: { active: Place }) {
  return (
    <Frame active={active}>
      <div className="lt-main pt-8">
        <div className="lt-col">
          {box({ width: 120 }, "lt-sk line")}
          {[0, 1, 2, 3].map((n) => (
            <div key={n}>{box({ height: 76, borderRadius: 14 })}</div>
          ))}
        </div>
        <div className="lt-aside">
          {box({ width: 120 }, "lt-sk line")}
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div key={n}>{box({ width: `${92 - n * 7}%`, margin: "9px 0" }, "lt-sk line")}</div>
          ))}
        </div>
      </div>
    </Frame>
  );
}
