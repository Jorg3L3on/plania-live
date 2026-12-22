"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import type { Card } from "@/contract/light-contract";
import { ANSWER_MAX, EFFECT_WORDS } from "@/lib/answers";
import { CardPhoto, type Photo } from "./card-photo";
import { CheckIcon, CloseIcon, KeyIcon } from "./icons";
import { Sheet } from "./sheet";
import { keepDraft, readDraft, useSend } from "./use-send";

type Props = { slug: string; project: string; title: string; card: Card; canPasskey: boolean; children: ReactNode };
type Mode = { is: "text"; action: "changes" | "reply" } | { is: "confirm"; option: Card["options"][number] | null } | null;

const about = (p: Photo) => `${p.label} (${p.viewport === "phone" ? "teléfono" : "escritorio"})`;

/** The photos of a card, what it says (`children`, the page's server part) and the ways to answer it. */
export function Responder({ slug, project, title, card, canPasskey, children }: Props) {
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [seen, setSeen] = useState<number | null>(null);
  const id = useId();
  const { send, pending, error, clear } = useSend(() => {
    keepDraft(card.id, "");
    setMode(null);
  });
  const on = { project: slug, card: card.id, rev: card.rev };
  const can = (a: Card["actions"][number]) => card.actions.includes(a);
  const words = EFFECT_WORDS[card.effect ?? "accept"];
  const close = () => {
    if (!pending) setMode(null);
  };
  const write = (action: "changes" | "reply", which: string | null = null) => {
    clear();
    setText(readDraft(card.id));
    setPhoto(which);
    setSeen(null);
    setMode({ is: "text", action });
  };
  const confirm = (option: Card["options"][number] | null) => {
    clear();
    setMode({ is: "confirm", option });
  };

  const photos = [...card.photos].sort((a, b) => Number(!!a.old) - Number(!!b.old) || Number(a.viewport === "desktop") - Number(b.viewport === "desktop"));
  const picked = card.photos.find((p) => p.id === photo) ?? null;
  const body = picked ? `Sobre la foto “${about(picked)}”: ${text.trim()}` : text.trim();
  const tooLong = body.length > ANSWER_MAX;
  const now = photos.filter((p) => !p.old);
  const needsKey = can("approve") || can("choose") || can("reply");

  return (
    <>
      {photos.length > 0 && <Photos photos={photos} open={setSeen} />}
      {children}

      {can("choose") && card.options.length > 0 && (
        <section className="lt-rsec" aria-labelledby={`${id}-o`}>
          <h2 id={`${id}-o`}>Elige una</h2>
          <ul className="lt-opts">
            {card.options.map((o) => (
              <li key={o.n}>
                <button type="button" className="lt-opt" onClick={() => confirm(o)} disabled={!canPasskey}>
                  <b>{o.label}</b>
                  {o.recommended && <span className="lt-pill">Recomendada</span>}
                  {o.effect && <span>{o.effect}</span>}
                  {o.cost && <span className="lt-cap">{o.cost}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {card.actions.length > 0 && (
        <div className="lt-rbar" role="group" aria-label="Responder">
          {card.hold && <p className="lt-cap">{card.hold}</p>}
          {needsKey && !canPasskey && (
            <p className="lt-cap">
              Para decidir desde aquí necesitas una passkey. <Link href="/salud#seguridad">Añádela en Salud</Link>
            </p>
          )}
          <div className="lt-rbar-row">
            {can("changes") && (
              <button type="button" className="cor-btn secondary" onClick={() => write("changes")}>
                Quiero cambios
              </button>
            )}
            {can("reply") && (
              <button type="button" className={`cor-btn ${can("choose") ? "secondary" : "primary"}`} onClick={() => write("reply")} disabled={!canPasskey}>
                {can("choose") ? "Responder otra cosa" : "Responder"}
              </button>
            )}
            {can("approve") && (
              <button type="button" className="cor-btn primary" onClick={() => confirm(null)} disabled={!canPasskey}>
                <CheckIcon size={16} />
                {words.button}
              </button>
            )}
          </div>
          {can("approve") && <p className="lt-cap">{words.what} Publicar sigue en tu Mac.</p>}
        </div>
      )}

      <Sheet open={mode?.is === "confirm"} onClose={close} labelledBy={`${id}-c`}>
        {mode?.is === "confirm" && (
          <>
            <span className="lt-toca-chip">{project}</span>
            <h2 id={`${id}-c`} className="lt-sheet-title">
              {mode.option ? "¿Eliges esta?" : words.ask}
            </h2>
            <p className="lt-sheet-what">{mode.option ? mode.option.label : title}</p>
            <ul className="lt-does">
              <li>
                <CheckIcon size={18} className="lt-good" />
                <span>{mode.option ? (mode.option.effect ?? "Plania sigue con esa opción.") : words.what}</span>
              </li>
              <li>
                <CloseIcon size={18} />
                <span>No se publica. Eso lo haces en Plania, en tu Mac.</span>
              </li>
            </ul>
            {error && (
              <p className="lt-bad" role="alert">
                {error}
              </p>
            )}
            <button type="button" className="cor-btn primary" disabled={pending} onClick={() => send(mode.option ? { action: "choose", ...on, option: mode.option.n } : { action: "approve", ...on })}>
              <KeyIcon size={18} />
              {pending ? "Confirmando…" : "Confirmar con passkey"}
            </button>
            <button type="button" className="cor-btn quiet" onClick={close} disabled={pending}>
              Todavía no
            </button>
          </>
        )}
      </Sheet>

      <Sheet open={mode?.is === "text"} onClose={close} labelledBy={`${id}-t`}>
        {mode?.is === "text" && (
          <form
            className="lt-sheet-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending && text.trim() && !tooLong) send({ action: mode.action, ...on, text: body });
            }}
          >
            <h2 id={`${id}-t`} className="lt-sheet-title">
              {mode.action === "changes" ? "¿Qué cambiarías?" : "Tu respuesta"}
            </h2>
            <textarea
              className="cor-textarea"
              aria-labelledby={`${id}-t`}
              rows={5}
              value={text}
              autoFocus
              onChange={(e) => {
                setText(e.target.value);
                keepDraft(card.id, e.target.value);
              }}
            />
            {mode.action === "changes" && now.length > 0 && (
              <fieldset className="lt-which">
                <legend className="lt-cap">¿Sobre qué foto? Opcional</legend>
                <div className="lt-which-row">
                  {now.map((p) => (
                    <button key={p.id} type="button" aria-pressed={photo === p.id} onClick={() => setPhoto(photo === p.id ? null : p.id)}>
                      <CardPhoto photo={p} />
                    </button>
                  ))}
                </div>
                {picked && <span className="lt-cap">{about(picked)}</span>}
              </fieldset>
            )}
            <p className="lt-cap">
              {mode.action === "changes" ? `El PO de ${project} lo recibe y el equipo hace otra ronda. No pide passkey: comentar no aprueba nada.` : "Responder decide cómo sigue el trabajo: se confirma con tu passkey."}
            </p>
            {tooLong && <p className="lt-bad">Son {body.length} caracteres; caben {ANSWER_MAX}.</p>}
            {error && (
              <p className="lt-bad" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="cor-btn primary" disabled={pending || !text.trim() || tooLong}>
              {mode.action === "reply" && <KeyIcon size={18} />}
              {pending ? "Enviando…" : "Enviar a Plania"}
            </button>
            <button type="button" className="cor-btn quiet" onClick={close} disabled={pending}>
              Cancelar
            </button>
          </form>
        )}
      </Sheet>

      <Viewer photos={photos} at={seen} go={setSeen} comment={can("changes") ? (p) => write("changes", p.old ? null : p.id) : null} />
    </>
  );
}

/** The photos, by size: phone or desktop when there are both. */
function Photos({ photos, open }: { photos: Photo[]; open: (n: number) => void }) {
  const kinds = (["phone", "desktop"] as const).filter((v) => photos.some((p) => p.viewport === v));
  const [view, setView] = useState(kinds[0]);
  // The card can change under an open page: a size that is gone gives way to the one there is.
  const shown = kinds.includes(view) ? view : kinds[0];
  return (
    <section className="lt-rsec lt-rphotos" aria-labelledby="fotos-h">
      <div className="lt-rphotos-head">
        <h2 id="fotos-h">Fotos</h2>
        {kinds.length > 1 && (
          <div className="lt-seg" role="group" aria-label="Tamaño">
            {kinds.map((v) => (
              <button key={v} type="button" className="cor-tab" aria-pressed={shown === v} onClick={() => setView(v)}>
                {v === "phone" ? "Teléfono" : "Escritorio"}
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className={`lt-shots ${shown}`}>
        {photos.map((p, n) =>
          p.viewport === shown ? (
            <li key={p.id}>
              <button type="button" onClick={() => open(n)} aria-label={`Ampliar: ${about(p)}${p.old ? ", antes" : ""}`}>
                <CardPhoto photo={p} />
                <span className="lt-cap cor-ellipsis">
                  {p.old && "Antes · "}
                  {p.label}
                </span>
              </button>
            </li>
          ) : null,
        )}
      </ul>
    </section>
  );
}

function Viewer({ photos, at, go, comment }: { photos: Photo[]; at: number | null; go: (n: number | null) => void; comment: ((p: Photo) => void) | null }) {
  const photo = at === null ? null : photos[at];
  return (
    <Sheet open={!!photo} onClose={() => go(null)} labelledBy="foto-t" wide>
      {photo && at !== null && (
        <div
          className="lt-viewer"
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" && at > 0) go(at - 1);
            if (e.key === "ArrowRight" && at < photos.length - 1) go(at + 1);
          }}
        >
          <div className="lt-viewer-shot" tabIndex={0} role="group" aria-label="Foto completa">
            <CardPhoto key={photo.id} photo={photo} full />
          </div>
          <div className="lt-viewer-foot">
            <button type="button" className="cor-btn secondary icon" aria-label="Anterior" disabled={at === 0} onClick={() => go(at - 1)}>
              ‹
            </button>
            <span className="lt-viewer-name" aria-live="polite">
              <b id="foto-t" className="cor-ellipsis">
                {photo.label}
              </b>
              <span className="lt-cap">
                {photo.viewport === "phone" ? "Teléfono" : "Escritorio"}
                {photo.old && " · antes"} · {at + 1} de {photos.length}
              </span>
            </span>
            <button type="button" className="cor-btn secondary icon" aria-label="Siguiente" disabled={at === photos.length - 1} onClick={() => go(at + 1)}>
              ›
            </button>
          </div>
          <div className="lt-rbar-row">
            <button type="button" className="cor-btn quiet" onClick={() => go(null)}>
              Cerrar
            </button>
            {comment && (
              <button type="button" className="cor-btn secondary" onClick={() => comment(photo)}>
                Comentar esta
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}
