"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState, useTransition } from "react";
import { deleteIdeaAction, leaveIdeaAction } from "@/app/actions/ideas";
import { cn } from "@/lib/utils";
import { IDEA_TEXT_MAX } from "@/server/ideas";
import { SendIcon } from "./icons";
import { COMPOSE_EVENT, IDEA_LEFT_EVENT } from "./pulse-store";
import { useHydrated } from "./seen";

type ProjectOption = { slug: string; title: string };
type Sent = { id: string; project: string; text: string; undone?: boolean };

const DRAFT_KEY = "light:draft";
const PROJECT_KEY = "light:project";
/** Up to this many projects are buttons (a segmented pill, pills on a phone); more become a select. */
const MAX_CHIPS = 4;
/** Below this width the docked composer is a sheet (light.css's phone breakpoint). */
const PHONE = "(max-width: 767px)";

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
 * «Dejar idea», Light's only write. Docked, it is a glass pill at the foot of the page (the project, the text, today's
 * quota, a round send button); on a phone it is a bottom sheet the tab bar opens. As `hero` (the Ideas page) it is the
 * page's glass card. ↵ sends (Shift ↵ for a new line); what you type survives a reload; what you just sent stays in
 * view with «Deshacer» until Plania picks it up. The server checks everything again.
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
  /** The page's hero card instead of its foot (the Ideas page): in the flow, taller, never a sheet. */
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
  // Only ever true on a phone: the sheet is open.
  const [open, setOpen] = useState(false);
  // On a phone the sheet closes after sending, so the receipt (and its undo) shows above the tab bar for a moment.
  const [toast, setToast] = useState<Sent | null>(null);
  const [pending, start] = useTransition();
  const area = useRef<HTMLTextAreaElement>(null);
  const sheet = useRef<HTMLElement>(null);
  // What had the focus before the sheet opened (the tab bar's «+»), to give it back when it closes.
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  // The tab bar, the palette or the «i» key open the composer; so does arriving at /ideas#nueva. On a phone the docked
  // one opens as a sheet; elsewhere the text box just takes the focus.
  useEffect(() => {
    const show = () => {
      const asSheet = !hero && window.matchMedia(PHONE).matches;
      if (asSheet) {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setOpen(true);
      }
      requestAnimationFrame(() => {
        area.current?.focus();
        if (hero) area.current?.scrollIntoView({ block: "center" });
      });
    };
    window.addEventListener(COMPOSE_EVENT, show);
    if (hydrated && window.location.hash === "#nueva") show();
    return () => window.removeEventListener(COMPOSE_EVENT, show);
  }, [hydrated, hero]);

  // A sheet left open on a phone turned sideways (or a window made wide) is no longer a sheet.
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia(PHONE);
    const change = () => !media.matches && setOpen(false);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [open]);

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
  function close() {
    setOpen(false);
    const back = opener.current;
    opener.current = null;
    if (back?.isConnected) requestAnimationFrame(() => back.focus());
  }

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
        if (open) close();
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

  // While the sheet is open, Tab stays inside it and Escape closes it.
  function trap(e: KeyboardEvent<HTMLElement>) {
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab" || !sheet.current) return;
    const focusable = [...sheet.current.querySelectorAll<HTMLElement>("button:not(:disabled), textarea, select, a[href]")].filter((el) => el.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  const titles = new Map(projects.map((p) => [p.slug, p.title]));
  const select = (className: string) => (
    <select aria-label="Proyecto" value={project} onChange={(e) => pick(e.target.value)} className={cn("lt-pick-select", className)}>
      {projects.map((p) => (
        <option key={p.slug} value={p.slug}>
          {p.title}
        </option>
      ))}
    </select>
  );
  const quotaText = (
    <>
      {quota.used} de {quota.limit} hoy
    </>
  );
  const quotaTone = left <= 0 ? "bad" : left <= 3 ? "low" : undefined;
  const Title = hero ? "h1" : "h2";
  const sents =
    sent.length > 0 ? (
      <ul className="lt-sents" aria-label="Recién dejadas">
        {sent.map((s) => (
          <li key={s.id} className="lt-sent">
            <span>
              {!lock && <b>{titles.get(s.project) ?? s.project} · </b>}
              {s.text} <span className="cor-muted">· esperando a Plania</span>
            </span>
            <button type="button" className="cor-btn quiet small" onClick={() => undo(s)} disabled={pending}>
              Deshacer
            </button>
          </li>
        ))}
      </ul>
    ) : null;

  return (
    <>
      {toast && !hero && (
        <div className="lt-toast" role="status">
          <span>Idea dejada · Plania la recoge sola</span>
          <button type="button" className="cor-btn secondary small" onClick={() => undo(toast)} disabled={pending}>
            Deshacer
          </button>
        </div>
      )}
      {open && <button type="button" className="lt-sheet-scrim" aria-label="Cerrar" tabIndex={-1} onClick={close} />}
      <section
        ref={sheet}
        className={cn("lt-composer", hero && "lt-glass hero")}
        data-composer
        data-open={open || undefined}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-labelledby={hero || open ? titleId : undefined}
        aria-label={hero || open ? undefined : "Dejar idea"}
        onKeyDown={trap}
      >
        <span className="lt-grab" aria-hidden />
        <div className="lt-composer-head lt-full-only">
          <span className="cor-label">Dejar idea</span>
          <span className={cn("cor-label", quotaTone)}>{quotaText}</span>
        </div>
        <Title id={titleId} className="cor-h1 lt-composer-title lt-full-only">
          {lock && title ? (
            <>
              Deja una idea para {title}. <span className="cor-muted">Plania la recoge sola.</span>
            </>
          ) : (
            <>
              Deja una idea. <span className="cor-muted">Plania la recoge sola.</span>
            </>
          )}
        </Title>
        {!hero && sents}
        <form
          className={cn("lt-composer-form", (lock || projects.length === 0) && "lock")}
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {!lock && select("lt-dock-only")}
          <div className="lt-composer-field">
            <textarea
              ref={area}
              aria-label="Tu idea"
              placeholder={hero ? "Qué te gustaría que Plania hiciera…" : lock && title ? `Deja una idea para ${title}…` : "Deja una idea. Plania la recoge sola…"}
              rows={hero ? 3 : 1}
              value={text}
              onChange={(e) => change(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                } else if (e.key === "Escape" && !open) {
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
          </div>
          {length > IDEA_TEXT_MAX * 0.8 && (
            <span className={cn("lt-composer-count", tooLong && "bad")}>
              {length.toLocaleString("es")} / {IDEA_TEXT_MAX.toLocaleString("es")}
            </span>
          )}
          <span className={cn("lt-composer-quota lt-dock-only", quotaTone)}>{quotaText}</span>
          <button type="submit" className="cor-btn primary icon lt-dock-only" aria-label={pending ? "Dejando idea" : "Dejar idea"} disabled={blocked}>
            <SendIcon />
          </button>
          <div className="lt-composer-foot lt-full-only">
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
                select("")
              ))}
            <div className="lt-composer-send">
              <span className="lt-cap lt-composer-note">{hero ? "La recoge en la próxima sincronización" : "Plania la recoge en su próxima sincronización."}</span>
              <button type="submit" className="cor-btn primary" disabled={blocked}>
                {pending ? "Dejando…" : "Dejar idea"}
              </button>
            </div>
          </div>
        </form>
        {(said || left <= 0) && (
          <p role="status" className={cn("lt-composer-said", (said?.bad || left <= 0) && "bad")}>
            {said?.text ?? `Ya dejaste las ${quota.limit} ideas de hoy. Mañana hay más.`}
          </p>
        )}
        {hero && sents}
      </section>
    </>
  );
}
