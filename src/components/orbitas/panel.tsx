// The project page's hero: one glass card with the orbit map and, beside it, the open initiatives as compact rows. On a
// phone the card holds the small map beside who works and the open PR, and the rows follow under it.
import type { ProjectData } from "@/contract/light-contract";
import { tocaFor } from "@/lib/orbitas";
import { InitiativeRow, WorkNow } from "@/components/screen/project";
import { OrbitMap } from "./sistema";

export function OrbitasPanel({ slug, data, paused }: { slug: string; data: ProjectData; paused: boolean }) {
  const n = data.initiatives.length;
  return (
    <section className="lt-glass lt-orb-hero lt-dim" aria-labelledby="orb-h">
      <div className="lt-orb-top">
        <h2 id="orb-h" className="cor-label">
          Órbitas · {n} {n === 1 ? "iniciativa abierta" : "iniciativas abiertas"}
        </h2>
        <span className="cor-label" aria-hidden>
          Plan → Construir → Revisar → Publicar
        </span>
      </div>
      <div className="lt-orb-body">
        <div className="lt-orb-box">
          <OrbitMap data={data} paused={paused} className="lt-desk" />
          <OrbitMap data={data} paused={paused} small className="lt-phone" />
          <div className="lt-phone lt-orb-work">
            <WorkNow data={data} paused={paused} />
          </div>
        </div>
        <div className="lt-orb-list">
          <h3 className="cor-label lt-phone">Iniciativas · {n}</h3>
          {n === 0 ? (
            <p className="lt-now-calm">Sin iniciativas abiertas.</p>
          ) : (
            data.initiatives.map((i) => <InitiativeRow key={i.key} slug={slug} i={i} toca={tocaFor(data.te_toca.items, i.title)} data={data} paused={paused} />)
          )}
        </div>
      </div>
    </section>
  );
}
