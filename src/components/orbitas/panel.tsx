"use client";

// Plania's Panel (plania/ui/src/components/corriente/panel.tsx) for Light: the orbits over the whole width, «Cómo leerlo»
// in the top left, «Te toca» in the top right, and a drawer with the picked thing's card or what waits on the owner.
// Read-only: the card links to Plania's words, never to an action.
import { useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import type { ProjectData } from "@/contract/light-contract";
import { orbitasOf, statusWord, type Punto } from "@/lib/orbitas";
import { RAIL_LABELS, TE_TOCA_VERBS } from "@/lib/rail";
import { COLOR, ESTADOS, Leyenda, OWNER_HOT, Sistema, stageFor } from "./sistema";

/** The map's room before it is measured: a 1360 px window with «Ahora» docked. */
const DEFAULT_BOX = { w: 940, h: 560 };

const PR_WORDS = { open: "abierto", draft: "borrador", merged: "fusionado", closed: "cerrado" } as const;
const KIND_WORDS: Record<Punto["kind"], string> = { initiative: "Iniciativa", idea: "Idea", toca: "Te toca", run: "Trabajo" };

function useBox(el: HTMLElement | null) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => {
      const w = Math.round(el.clientWidth);
      const h = Math.round(el.clientHeight);
      if (w > 0 && h > 0) setBox((b) => (b && b.w === w && b.h === h ? b : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return box;
}

const X = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export function OrbitasPanel({ data, paused, now }: { data: ProjectData; paused: boolean; now: number }) {
  const o = useMemo(() => orbitasOf(data, { now, paused }), [data, now, paused]);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const box = useBox(el);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<"pick" | "toca" | null>(null);
  const [howto, setHowto] = useState(false);
  const [hot, setHot] = useState<string | null>(null);

  // «N te esperan» in the header lands here with #te-toca: open the list.
  useEffect(() => {
    const open = () => {
      if (window.location.hash === "#te-toca" && o.toca.length) setDrawer("toca");
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [o.toca.length]);
  useEffect(() => {
    if (!drawer && !howto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDrawer(null);
      setHowto(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, howto]);

  const sheet = !!box && box.w < 720;
  // Until the box is measured (on the server and in the first paint) the orbits are drawn for a common desktop map
  // and centred with CSS, so the page arrives with its map instead of an empty frame.
  const size = box ?? DEFAULT_BOX;
  // The drawer takes the right of a wide map, so the orbits fit the room it leaves.
  const room = { w: drawer && !sheet ? Math.max(320, size.w - 380) : size.w, h: size.h };
  const g = stageFor(room.w / room.h);
  const scale = Math.min(room.w / g.w, room.h / g.h);
  const cam: CSSProperties = box
    ? { transform: `translate(${(room.w - g.w * scale) / 2}px, ${(room.h - g.h * scale) / 2}px)` }
    : { position: "absolute", left: "50%", top: "50%", transform: `translate(${(-g.w * scale) / 2}px, ${(-g.h * scale) / 2}px)` };
  const pick = selected ? (o.byId.get(selected) ?? null) : null;

  const select = (id: string) => {
    setSelected(id);
    setDrawer("pick");
  };

  return (
    <div className="ob-main">
      <div ref={setEl} className={["ob-box", sheet && "sheet", drawer && "open"].filter(Boolean).join(" ")}>
        <div className="ob-view">
          <div className="ob-cam" style={cam}>
            <Sistema o={o} g={g} scale={scale} selected={selected} onSelect={select} paused={paused} hot={hot} onHot={setHot} onToca={() => setDrawer("toca")} />
          </div>
        </div>

        <div className="ob-float ob-tools">
          <button type="button" className="ob-tool" aria-expanded={howto} onClick={() => setHowto((v) => !v)}>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <circle cx="8" cy="8" r="6.2" />
              <path d="M8 7.3v3.6M8 5.1v.1" strokeLinecap="round" />
            </svg>
            Cómo leerlo
          </button>
          {howto && (
            <div className="ob-howto" role="dialog" aria-label="Cómo leer el panel">
              <h2>Cómo leer el panel</h2>
              <Leyenda />
            </div>
          )}
        </div>

        {o.toca.length > 0 && (
          <button
            type="button"
            className="ob-float ob-pill"
            aria-expanded={drawer === "toca"}
            onClick={() => setDrawer((d) => (d === "toca" ? null : "toca"))}
            onMouseEnter={() => setHot(OWNER_HOT)}
            onMouseLeave={() => setHot(null)}
          >
            <i aria-hidden />
            Te toca
            <b>{o.toca.length}</b>
          </button>
        )}

        <aside className="ob-float ob-drawer" data-open={drawer ? "" : undefined} aria-hidden={!drawer} style={{ width: sheet ? undefined : 360 }}>
          <div className="ob-dh">
            {drawer === "toca" ? (
              <h2>
                Te toca <b>{o.toca.length}</b>
              </h2>
            ) : (
              <span className="ob-dh-kind">{pick ? (pick.folded ? "Agrupadas" : KIND_WORDS[pick.kind]) : ""}</span>
            )}
            <button type="button" className="ob-x" aria-label="Cerrar" onClick={() => setDrawer(null)} tabIndex={drawer ? 0 : -1}>
              <X />
            </button>
          </div>
          <div className="ob-dbody" key={drawer === "toca" ? "toca" : (pick?.id ?? "none")}>
            {drawer === "toca" ? (
              <ul className="ob-tl">
                {o.toca.map((t, i) => {
                  const glyph = [...o.byId.values()].find((p) => p.toca === t && !p.folded);
                  return (
                    <li
                      key={i}
                      className={glyph && hot === glyph.id ? "hot" : undefined}
                      style={{ "--i": i } as CSSProperties}
                      onMouseEnter={() => setHot(glyph?.id ?? null)}
                      onMouseLeave={() => setHot(null)}
                    >
                      <button type="button" className="ob-tt" onClick={() => glyph && select(glyph.id)} disabled={!glyph}>
                        <span className="ob-eye amber">
                          {TE_TOCA_VERBS[t.kind]} · {RAIL_LABELS[t.column]}
                        </span>
                        <b>{t.title}</b>
                        <span>Se responde en Plania.</span>
                      </button>
                    </li>
                  );
                })}
                {data.te_toca.count > o.toca.length && <li className="ob-card hint">y {data.te_toca.count - o.toca.length} más en Plania</li>}
              </ul>
            ) : pick ? (
              <Card p={pick} paused={paused} onPick={select} />
            ) : (
              <p className="ob-card hint">Toca un punto para ver qué es y cómo va.</p>
            )}
          </div>
        </aside>

        {o.puntos.length === 0 && !paused && (
          <p className="ob-float ob-empty">
            Nada abierto todavía. Deja una idea abajo: <i>aparece en el anillo de fuera</i>.
          </p>
        )}
      </div>
    </div>
  );
}

/** The picked thing: what it is, how it is, its phases, what comes next and its PR. */
function Card({ p, paused, onPick }: { p: Punto; paused: boolean; onPick: (id: string) => void }) {
  const style = { "--c": COLOR[p.estado] } as CSSProperties;
  if (p.folded) {
    return (
      <div className="ob-card pick" style={style}>
        <h2 className="ob-title">{p.folded.length} más en este anillo</h2>
        <p className="ob-line">Agrupadas para que el anillo se lea.</p>
        <div className="ob-fold">
          {p.folded.map((q) => (
            <button key={q.id} type="button" onClick={() => onPick(q.id)} style={{ "--c": COLOR[q.estado] } as CSSProperties}>
              <i aria-hidden />
              <span>{q.title}</span>
              <em>{ESTADOS[q.estado]}</em>
            </button>
          ))}
        </div>
      </div>
    );
  }
  const state = paused && p.estado === "moving" ? "en pausa" : ESTADOS[p.estado];
  const now = p.pasos.find((s) => s.s === "now");
  const nextStep = p.pasos[p.pasos.findIndex((s) => s.s === "now") + 1];
  return (
    <div className="ob-card pick" style={style}>
      <div className="ob-head">
        <p className="ob-state">
          {state}
          {p.status && <span>· {p.kind === "initiative" ? statusWord(p.status) : p.status}</span>}
        </p>
        <h2 className="ob-title">{p.title}</h2>
        {p.key && p.key !== p.title && <span className="cor-key">{p.key}</span>}
      </div>
      {p.total > 1 && (
        <div className="ob-prog">
          <div className="top">
            <span className="ob-eye">{p.kind === "initiative" ? "Fases" : "Etapas"}</span>
            <span className="count">
              {p.done} de {p.total}
            </span>
          </div>
          <div className="segs" aria-hidden>
            {p.pasos.map((s, i) => (
              <i key={i} className={s.s === "done" ? "done" : s.s === "now" ? "now" : undefined} />
            ))}
          </div>
        </div>
      )}
      {(now || p.nextAction) && p.total > 1 && (
        <dl className="ob-nx">
          {now && (
            <div className="now">
              <dt>Ahora</dt>
              <dd>{p.nextAction ?? now.title}</dd>
            </div>
          )}
          {nextStep && (
            <div>
              <dt>Luego</dt>
              <dd>{nextStep.title}</dd>
            </div>
          )}
        </dl>
      )}
      {p.agent && (
        <p className="ob-line">
          <span className="cor-agent mr-2 inline-block size-2 align-middle" aria-hidden /> {p.agent.agent}
          {p.agent.role && p.agent.role.toLowerCase() !== p.agent.agent.toLowerCase() && <span className="cor-muted"> · {p.agent.role}</span>} trabaja en <span className="cor-key">{p.agent.task_key}</span>
        </p>
      )}
      {p.toca && (
        <p className="ob-line">
          <span className="cor-amber">{TE_TOCA_VERBS[p.toca.kind]}</span>: {p.toca.title}. Se responde en Plania.
        </p>
      )}
      {p.pr && (
        <footer>
          <span className="ob-eye">
            PR #{p.pr.number} · {PR_WORDS[p.pr.state]}
          </span>
          <a className="ob-open" href={p.pr.url} target="_blank" rel="noreferrer noopener">
            Abrir en GitHub →
          </a>
        </footer>
      )}
    </div>
  );
}
