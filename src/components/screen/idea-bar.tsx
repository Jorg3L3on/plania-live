"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteIdeaAction, leaveIdeaAction } from "@/app/actions/ideas";
import { cn } from "@/lib/utils";
import { IDEA_TEXT_MAX } from "@/server/ideas";
import { COMPOSE_EVENT, IDEA_LEFT_EVENT } from "./pulse-store";
import { useHydrated } from "./seen";

type ProjectOption = { slug: string; title: string };
type Sent = { id: string; project: string; text: string; undone?: boolean };

const DRAFT_KEY = "light:draft";
const PROJECT_KEY = "light:project";
const MAX_CHIPS = 4;

function stored(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function store(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Private mode: the draft just isn't kept.
  }
}

/**
 * «Dejar idea», Light's only write, at the foot of the page: the project as chips, the text (≤ 2,000), today's quota
 * and the page's one white button. ↵ sends (Shift ↵ for a new line); what you type survives a reload; what you just
 * sent stays in view with «Deshacer» until Plania picks it up. On a phone it is a sheet the tab bar opens. The server
 * checks everything again.
 */
export function IdeaBar(props: { projects: ProjectOption[]; defaultProject?: string; quota: { used: number; limit: number }; hero?: boolean }) {
  // The draft and the last project live in this browser, so the form mounts again once they can be read.
  const hydrated = useHydrated();
  return <Composer key={hydrated ? "browser" : "server"} hydrated={hydrated} {...props} />;
}

function Composer({
  projects,
  defaultProject,
  quota,
  hero = false,
  hydrated,
}: {
  projects: ProjectOption[];
  defaultProject?: string;
  quota: { used: number; limit: number };
  /** The page's opening instead of its foot (the Ideas page): in the flow, taller, never a sheet. */
  hero?: boolean;
  hydrated: boolean;
}) {
  const lock = !!defaultProject;
  const [project, setProject] = useState(() => {
    const last = hydrated && !lock ? stored(PROJECT_KEY) : "";
    return defaultProject ?? (projects.some((p) => p.slug === last) ? last : (projects[0]?.slug ?? ""));
  });
  const [text, setText] = useState(() => (hydrated ? stored(DRAFT_KEY) : ""));
  const [sent, setSent] = useState<Sent[]>([]);
  const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null);
  const [ghost, setGhost] = useState<{ n: number; text: string } | null>(null);
  const [open, setOpen] = useState(false);
  // On a phone the sheet closes after sending, so the receipt (and its undo) shows above the tab bar for a moment.
  const [toast, setToast] = useState<Sent | null>(null);
  const [pending, start] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);

  // The tab bar (or the «i» key) opens the composer; so does arriving at /ideas#nueva.
  useEffect(() => {
    const show = () => {
      setOpen(!hero);
      requestAnimationFrame(() => {
        area.current?.focus();
        if (hero) area.current?.scrollIntoView({ block: "center" });
      });
    };
    window.addEventListener(COMPOSE_EVENT, show);
    if (hydrated && window.location.hash === "#nueva") show();
    return () => window.removeEventListener(COMPOSE_EVENT, show);
  }, [hydrated, hero]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  const length = text.trim().length;
  const tooLong = length > IDEA_TEXT_MAX;
  const left = quota.limit - quota.used;
  const title = projects.find((p) => p.slug === project)?.title;
  const blocked = pending || length === 0 || tooLong || left <= 0;

  const change = (value: string) => {
    setText(value);
    store(DRAFT_KEY, value);
  };
  const pick = (slug: string) => {
    setProject(slug);
    store(PROJECT_KEY, slug);
    area.current?.focus();
  };

  function send() {
    if (blocked) return;
    const body = text.trim();
    const form = new FormData();
    form.set("project", project);
    form.set("text", body);
    // The text leaves the box at once; it comes back if the server refuses it.
    setGhost({ n: (ghost?.n ?? 0) + 1, text: body });
    change("");
    setSaid(null);
    start(async () => {
      const result = await leaveIdeaAction({ status: "idle" }, form);
      if (result.status === "ok") {
        setSent((list) => [{ id: result.id, project, text: body }, ...list].slice(0, 3));
        setToast({ id: result.id, project, text: body });
        setOpen(false);
        window.dispatchEvent(new Event(IDEA_LEFT_EVENT));
      } else if (result.status === "error") {
        change(result.text || body);
        setSaid({ bad: true, text: result.message });
      }
    });
  }

  function undo(idea: Sent) {
    setToast(null);
    const form = new FormData();
    form.set("id", idea.id);
    start(async () => {
      const result = await deleteIdeaAction({ status: "idle" }, form);
      if (result.status === "ok") {
        setSent((list) => list.filter((s) => s.id !== idea.id));
        if (!text) change(idea.text);
        setSaid({ bad: false, text: "Idea retirada. El texto vuelve a estar en la caja." });
      } else if (result.status === "error") {
        setSent((list) => list.filter((s) => s.id !== idea.id));
        setSaid({ bad: true, text: result.message });
      }
    });
  }

  const titles = new Map(projects.map((p) => [p.slug, p.title]));
  return (
    <>
      {toast && !hero && (
        <div className="lt-toast" role="status">
          <span aria-hidden className="lt-mark idea" />
          <span>Idea dejada · Plania la recoge sola</span>
          <button type="button" className="cor-btn secondary small" onClick={() => undo(toast)} disabled={pending}>
            Deshacer
          </button>
        </div>
      )}
      {open && <button type="button" className="lt-sheet-scrim" aria-label="Cerrar" onClick={() => setOpen(false)} />}
      <section aria-label={hero ? undefined : "Dejar idea"} className={hero ? "lt-composer hero" : "lt-composer"} data-composer data-open={open || undefined}>
        {sent.length > 0 && (
          <div className="mb-2 flex flex-col gap-1" aria-live="polite">
            {sent.map((s) => (
              <div key={s.id} className="lt-sent">
                <span aria-hidden className="lt-mark idea" />
                <span>
                  {!lock && <b>{titles.get(s.project) ?? s.project} </b>}
                  Tu idea: {s.text} <span className="cor-cap">· esperando a Plania</span>
                </span>
                <button type="button" className="cor-btn secondary small" style={{ minHeight: 32 }} onClick={() => undo(s)} disabled={pending}>
                  Deshacer
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          className="lt-composer-shell"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {!lock &&
            (projects.length <= MAX_CHIPS ? (
              <div className="lt-picks" role="radiogroup" aria-label="Proyecto">
                {projects.map((p) => (
                  <button key={p.slug} type="button" role="radio" aria-checked={p.slug === project} className="lt-pick" onClick={() => pick(p.slug)}>
                    {p.title}
                  </button>
                ))}
              </div>
            ) : (
              <select aria-label="Proyecto" value={project} onChange={(e) => pick(e.target.value)} className="cor-select" style={{ border: 0, background: "transparent" }}>
                {projects.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.title}
                  </option>
                ))}
              </select>
            ))}
          <textarea
            ref={area}
            aria-label="Idea"
            placeholder={title ? `Una idea para ${title}: Plania la recoge en la próxima sincronización…` : "Una idea para Plania…"}
            rows={hero ? 2 : 1}
            value={text}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              } else if (e.key === "Escape") {
                setOpen(false);
                e.currentTarget.blur();
              }
            }}
            className="lt-composer-text"
          />
          {ghost && (
            <span key={ghost.n} className="lt-ghost" aria-hidden onAnimationEnd={() => setGhost(null)}>
              {ghost.text}
            </span>
          )}
          <span className="lt-composer-meta flex items-center gap-2">
            {length > IDEA_TEXT_MAX * 0.8 && (
              <span className={cn("cor-cap tabular-nums", tooLong && "lt-bad")}>
                {length.toLocaleString("es")} / {IDEA_TEXT_MAX.toLocaleString("es")}
              </span>
            )}
            <span className={cn("cor-cap whitespace-nowrap", left <= 0 ? "lt-bad" : left <= 3 && "cor-amber")}>
              {quota.used} de {quota.limit} hoy
            </span>
            <kbd className="lt-kbd lt-desk">↵</kbd>
          </span>
          <button type="submit" className="cor-btn primary" disabled={blocked}>
            {pending ? "Dejando…" : "Dejar idea"}
          </button>
        </form>
        {(said || left <= 0) && (
          <p role="status" className={cn("lt-composer-said", (said?.bad || left <= 0) && "bad")}>
            {said?.text ?? `Ya dejaste las ${quota.limit} ideas de hoy. Mañana hay más.`}
          </p>
        )}
      </section>
    </>
  );
}
