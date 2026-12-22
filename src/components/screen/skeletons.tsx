import type { CSSProperties, ReactNode } from "react";
import { Shell, type Place } from "./shell";

// What each page shows while its data loads: the real header (it needs no data) over the page's own shapes, so
// nothing jumps when the content lands. Built from light.css only (glass, .lt-sk, the layout classes), so a screen's
// own stylesheet can change without breaking its skeleton. Decorative, hidden from assistive tech, with one polite
// «Cargando».

const sk = (style: CSSProperties, kind = "") => <div className={kind ? `lt-sk ${kind}` : "lt-sk"} style={style} />;
const lines = (widths: number[], gap = 12) => (
  <div className="flex flex-col" style={{ gap }}>
    {widths.map((w, n) => (
      <div key={n}>{sk({ width: `${w}%` }, "line")}</div>
    ))}
  </div>
);

function Frame({ active, children }: { active?: Place; children: ReactNode }) {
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

/** Corriente: the pulse on the left, the «Te toca» hero and the stream in the middle, «Ahora» on the right. */
export function HomeSkeleton() {
  return (
    <Frame active="corriente">
      <div className="lt-main" style={{ paddingTop: 24 }}>
        <div className="lt-aside lt-desk pt-2">
          <div className="flex items-center gap-4">
            {sk({ width: 96, height: 96, borderRadius: "50%", flex: "none" })}
            <div className="flex flex-1 flex-col gap-2.5">{lines([90, 70, 60, 45], 10)}</div>
          </div>
          {sk({ height: 44, borderRadius: 6 })}
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((n) => (
              <div key={n}>{sk({ height: 30, width: 36, borderRadius: 8 })}</div>
            ))}
          </div>
        </div>
        <div className="lt-col">
          <div className="lt-glass flex flex-col gap-4 p-8">
            {sk({ width: 220 }, "line")}
            {sk({ height: 34, width: "min(520px, 90%)", borderRadius: 10 })}
            {lines([80, 64])}
            {sk({ width: 170 }, "pill")}
          </div>
          <div className="lt-glass flat flex flex-col gap-3 px-6 py-5">
            {sk({ width: 120 }, "line")}
            {[0, 1, 2].map((n) => (
              <div key={n} className="flex items-center gap-4" style={{ minHeight: 56 }}>
                {sk({ width: 32, height: 32, borderRadius: 10, flex: "none" })}
                <div className="flex w-[150px] flex-none flex-col gap-2">{lines([70, 100], 8)}</div>
                {sk({ flex: 1, height: 36, borderRadius: 999 })}
              </div>
            ))}
          </div>
        </div>
        <div className="lt-aside lt-desk items-end pt-2">
          {sk({ height: 56, width: 150, borderRadius: 12 })}
          {sk({ width: 130 }, "line")}
          <div className="flex w-full flex-col gap-4">
            {[0, 1, 2].map((n) => (
              <div key={n} className="flex items-center gap-3">
                {sk({ width: 10, height: 10, borderRadius: "50%", flex: "none" })}
                <div className="flex-1">{lines([60, 85], 8)}</div>
              </div>
            ))}
          </div>
          <div className="lt-glass flat w-full p-[18px]">{lines([40, 90, 80, 85, 70], 10)}</div>
        </div>
      </div>
    </Frame>
  );
}

/** A project: its title and numerals on the left, the orbit card and the ideas in the middle, «Ahora» on the right. */
export function ProjectSkeleton() {
  return (
    <Frame>
      <div className="lt-main" style={{ paddingTop: 24 }}>
        <div className="lt-aside pt-2">
          {sk({ width: 110 }, "line")}
          <div className="flex items-center gap-3.5">
            {sk({ width: 52, height: 52, borderRadius: 16, flex: "none" })}
            <div className="flex flex-1 flex-col gap-2.5">
              {sk({ height: 26, width: "70%", borderRadius: 8 })}
              {sk({ width: "45%" }, "line")}
            </div>
          </div>
          {lines([95, 60])}
          <div className="grid grid-cols-2 gap-x-3 gap-y-6">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="flex flex-col gap-2.5">
                {sk({ height: 30, width: 44, borderRadius: 8 })}
                {sk({ width: 70 }, "line")}
              </div>
            ))}
          </div>
        </div>
        <div className="lt-col">
          <div className="lt-glass flex flex-col gap-6 p-8">
            {sk({ width: 240 }, "line")}
            <div className="flex flex-wrap items-center gap-8">
              {sk({ width: 300, height: 300, borderRadius: "50%", flex: "none", maxWidth: "100%" })}
              <div className="flex min-w-[220px] flex-1 flex-col gap-7">
                {[0, 1, 2].map((n) => (
                  <div key={n} className="flex flex-col gap-3">
                    {sk({ height: 18, width: `${78 - n * 12}%`, borderRadius: 6 })}
                    {sk({ height: 4, borderRadius: 2 })}
                    {sk({ width: "55%" }, "line")}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="lt-glass flat flex flex-col gap-4 px-6 py-5">
            {sk({ width: 160 }, "line")}
            <div className="grid grid-cols-5 gap-3">
              {[0, 1, 2, 3, 4].map((n) => (
                <div key={n}>{sk({ height: n % 2 ? 0 : 72, borderRadius: 14 })}</div>
              ))}
            </div>
          </div>
        </div>
        <div className="lt-aside lt-desk">
          <div className="lt-glass flat flex flex-col gap-3 p-5">
            {sk({ width: 110 }, "line")}
            {sk({ height: 20, width: "85%", borderRadius: 6 })}
            {lines([70, 90])}
          </div>
          <div className="lt-glass flat flex flex-col gap-3 p-5">
            {sk({ width: 150 }, "line")}
            {lines([85, 60, 75])}
          </div>
          <div className="lt-glass flat flex flex-col gap-3 p-5">
            {sk({ width: 120 }, "line")}
            {lines([80])}
          </div>
        </div>
      </div>
    </Frame>
  );
}

/** Ideas and Salud: a ring and numerals on the left, the hero card and one panel in the middle, small cards on the right. */
export function ListSkeleton({ active }: { active: Place }) {
  return (
    <Frame active={active}>
      <div className="lt-main" style={{ paddingTop: 24 }}>
        <div className="lt-aside lt-desk pt-2">
          <div className="flex items-center gap-4">
            {sk({ width: 96, height: 96, borderRadius: "50%", flex: "none" })}
            <div className="flex flex-1 flex-col gap-2.5">{lines([80, 95, 60], 10)}</div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((n) => (
              <div key={n} className="flex flex-col gap-2.5">
                {sk({ height: 30, width: 36, borderRadius: 8 })}
                {sk({ width: 56 }, "line")}
              </div>
            ))}
          </div>
          {sk({ height: 56, borderRadius: 10 })}
        </div>
        <div className="lt-col">
          <div className="lt-glass flex flex-col gap-5 p-8">
            {sk({ width: 160 }, "line")}
            {sk({ height: 34, width: "min(460px, 85%)", borderRadius: 10 })}
            {sk({ height: 96, borderRadius: 20 })}
            {sk({ width: 150 }, "pill")}
          </div>
          <div className="lt-glass flat flex flex-col gap-4 px-6 py-5">
            {sk({ width: 130 }, "line")}
            {lines([72, 58, 66])}
          </div>
        </div>
        <div className="lt-aside">
          {sk({ width: 150 }, "line")}
          <div className="lt-glass flat flex flex-col gap-3 p-5">{lines([92, 85, 78, 71, 64], 12)}</div>
          {lines([88, 74, 81])}
        </div>
      </div>
    </Frame>
  );
}

/** Something that waits, a task, or the owner's answers: a heading, then a strip of photos and some lines. */
export function ReviewSkeleton() {
  return (
    <Frame>
      <div className="lt-review">
        {sk({ width: 120 }, "pill")}
        <div className="flex flex-col gap-3">
          {sk({ width: 130 }, "line")}
          {sk({ height: 32, width: "min(480px, 90%)", borderRadius: 10 })}
          {lines([80, 60])}
        </div>
        <div className="flex gap-3 overflow-hidden">
          {[0, 1, 2].map((n) => (
            <div key={n}>{sk({ width: 158, height: 300, borderRadius: 18 })}</div>
          ))}
        </div>
      </div>
    </Frame>
  );
}
