"use client";

import { useState, useTransition } from "react";
import { withdrawAnswerAction } from "@/app/actions/answers";
import { reasonWord, SENT_WORDS, type AnswerView } from "@/lib/answers";
import { freshness } from "@/lib/freshness";
import { useNow } from "./clock";
import { LocalTime } from "./local-time";
import { usePulse } from "./pulse-store";

/** Whether the Mac is silent, by the page's own pulse. */
function useAsleep(): Date | null {
  const pulse = usePulse();
  const now = useNow(15_000);
  if (now === null || pulse.sync === null) return null;
  const f = freshness(pulse.sync, now, pulse.due);
  return f.kind === "stale" ? f.since : null;
}

export function Withdraw({ id }: { id: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="lt-withdraw">
      <button
        type="button"
        className="cor-btn secondary small"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const out = await withdrawAnswerAction(id).catch(() => null);
            if (out?.status !== "ok") setSaid(out?.message ?? "Sin conexión con Light. Vuelve a intentarlo.");
          })
        }
      >
        {pending ? "Retirando…" : "Retirar mi respuesta"}
      </button>
      <span className="lt-cap" role="status">
        {said ?? "Puedes retirarla hasta que Plania la recoja."}
      </span>
    </div>
  );
}

const STEPS = [
  { title: "Guardada en Light", line: "Ya puedes cerrar la app." },
  { title: "Plania la recoge", line: "Tarda unos segundos con la Mac encendida." },
  { title: "Aplicada", line: "Aquí verás qué hizo Plania con ella." },
];

/** Where an answer is: kept in Light, picked up, applied; or why it was not. */
export function AnswerState({ answer }: { answer: AnswerView }) {
  const asleep = useAsleep();
  const { status } = answer;
  const at = status === "pending" ? 0 : status === "delivered" ? 1 : 2;
  const waiting = status === "pending" && asleep;
  const title = status === "refused" ? "No se aplicó" : status === "applied" ? "Plania la aplicó" : status === "delivered" ? "Plania la recogió" : waiting ? "Guardada. Tu Mac está dormida" : "Enviada a Plania";
  return (
    <section className="lt-glass lt-sent-card" aria-labelledby="sent-h">
      <span className={`cor-label${status === "refused" ? " bad" : status === "applied" ? " good" : " acc"}`}>Tu respuesta</span>
      <h2 id="sent-h" className="lt-sheet-title" role="status">
        {title}
      </h2>
      {status === "refused" && <p className="cor-text">{reasonWord(answer.reason)}</p>}
      {waiting && (
        <p className="cor-text">
          Plania no se conecta desde las <LocalTime iso={asleep.toISOString()} withDate />. Recogerá tu respuesta en cuanto despierte.
        </p>
      )}
      <p className="lt-said">
        <b>{SENT_WORDS[answer.action]}</b>
        {answer.text && <span>«{answer.text}»</span>}
        <span className="cor-cap">
          <LocalTime iso={answer.createdAt} withDate />
        </span>
      </p>
      {status !== "refused" && !waiting && (
        <ol className="lt-steps">
          {STEPS.map((s, n) => (
            <li key={s.title} className={n <= at ? "done" : undefined} aria-current={n === at ? "step" : undefined}>
              <b>{s.title}</b>
              <span className="lt-cap">{s.line}</span>
            </li>
          ))}
        </ol>
      )}
      {status === "pending" && <Withdraw id={answer.id} />}
    </section>
  );
}
