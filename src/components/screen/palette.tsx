"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { JumpItem } from "@/app/api/jump/route";
import { SearchIcon } from "./icons";
import { Logo } from "./logo";
import { COMPOSE_EVENT } from "./pulse-store";

const OPEN_EVENT = "light:palette";

type Row = JumpItem & { run?: () => void; keys?: string };

// The list in three groups, in this order: projects, places and actions, then initiatives and ideas by key.
const GROUPS = ["projects", "actions", "keys"] as const;
type Group = (typeof GROUPS)[number];
const GROUP_LABEL: Record<Group, string> = { projects: "Proyectos", actions: "Ir y hacer", keys: "Iniciativas e ideas" };
const groupOf = (row: Row): Group => (row.key ? "keys" : row.keys ? "actions" : "projects");
const waits = (row: Row) => /te esper/.test(row.hint);

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The header's «Buscar o saltar» pill (an icon on a phone). The palette itself is mounted once, by the shell. */
export function PaletteButton() {
  return (
    <button
      type="button"
      className="lt-ctl lt-search"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      aria-haspopup="dialog"
      aria-label="Buscar o saltar"
      aria-keyshortcuts="Control+K"
    >
      <SearchIcon size={14} />
      <span className="lt-wide">
        Buscar o saltar <kbd className="lt-kbd">Ctrl K</kbd>
      </span>
    </button>
  );
}

/** Opens the page's composer (a sheet on a phone); a page without one sends you to Ideas with it open. */
export function useCompose() {
  const router = useRouter();
  return useCallback(() => {
    if (document.querySelector("[data-composer]")) window.dispatchEvent(new Event(COMPOSE_EVENT));
    else router.push("/ideas#nueva");
  }, [router]);
}

/**
 * The command palette and the keys: Ctrl/⌘ K or «/» to open, then a project, an initiative key or an action.
 * Outside it: «g c» Corriente, «g i» Ideas, «g s» Salud, «i» an idea, «j»/«k» down and up the page's rows.
 * It only moves you around; nothing here acts on Plania.
 */
export function Palette() {
  const router = useRouter();
  const compose = useCompose();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [items, setItems] = useState<JumpItem[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    back.current?.focus();
  }, []);
  const show = useCallback(() => {
    back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setAt(0);
    setOpen(true);
    fetch("/api/jump", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: JumpItem[] }) => setItems(d.items))
      .catch(() => {});
  }, []);

  const rows = useMemo<Row[]>(() => {
    const actions: Row[] = [
      { label: "Corriente", hint: "ir", keys: "g c", href: "/" },
      { label: "Ideas y actividad", hint: "ir", keys: "g i", href: "/ideas" },
      { label: "Salud y sesiones", hint: "ir", keys: "g s", href: "/salud" },
      { label: "Dejar una idea…", hint: "acción", keys: "i", href: "", run: compose },
    ];
    const all = [...items.filter((i) => !i.key), ...actions, ...items.filter((i) => i.key)];
    const q = fold(query.trim());
    return (q ? all.filter((r) => fold(`${r.key ?? ""} ${r.label}`).includes(q)) : all).slice(0, 12);
  }, [items, query, compose]);

  const go = useCallback(
    (row: Row | undefined) => {
      if (!row) return;
      setOpen(false);
      if (row.run) row.run();
      else router.push(row.href);
    },
    [router],
  );

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close();
        else show();
        return;
      }
      if (open || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const key = e.key.toLowerCase();
      if (Date.now() - g < 1000 && (key === "c" || key === "i" || key === "s")) {
        g = 0;
        e.preventDefault();
        router.push(key === "c" ? "/" : key === "i" ? "/ideas" : "/salud");
      } else if (key === "g") g = Date.now();
      else if (key === "/" || key === "?") {
        e.preventDefault();
        show();
      } else if (key === "i") {
        e.preventDefault();
        compose();
      } else if (key === "j" || key === "k") {
        const stops = [...document.querySelectorAll<HTMLElement>("[data-row]")];
        if (stops.length === 0) return;
        const i = stops.indexOf(document.activeElement as HTMLElement);
        const next = key === "j" ? Math.min(stops.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
        e.preventDefault();
        stops[next]?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, show);
    };
  }, [open, close, show, compose, router]);

  if (!open) return null;
  const active = Math.min(at, Math.max(0, rows.length - 1));
  return (
    <div className="lt-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar o saltar"
        className="lt-palette"
        onKeyDown={(e) => {
          if (e.key === "Escape") return close();
          if (!["ArrowDown", "ArrowUp", "Enter", "Tab"].includes(e.key)) return;
          e.preventDefault();
          if (e.key === "ArrowDown") setAt(Math.min(rows.length - 1, active + 1));
          else if (e.key === "ArrowUp") setAt(Math.max(0, active - 1));
          else if (e.key === "Enter") go(rows[active]);
        }}
      >
        <label className="lt-palette-in">
          <SearchIcon size={18} />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="lt-palette-list"
            aria-activedescendant={rows[active] ? `lt-palette-${active}` : undefined}
            aria-label="Proyecto, clave o acción"
            placeholder="Un proyecto, una clave como PL-42 o una acción…"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setAt(0);
            }}
          />
          <kbd className="lt-kbd">Esc</kbd>
        </label>
        <div id="lt-palette-list" role="listbox" aria-label="Resultados" className="lt-palette-list">
          {rows.length === 0 && <p className="cor-text px-4 py-3">Nada con ese nombre.</p>}
          {GROUPS.map((group) => {
            const members = rows.map((row, i) => [row, i] as const).filter(([row]) => groupOf(row) === group);
            if (members.length === 0) return null;
            return (
              <div key={group} role="group" aria-labelledby={`lt-palette-g-${group}`} className="lt-palette-group">
                <span id={`lt-palette-g-${group}`} role="presentation" className="cor-label">
                  {GROUP_LABEL[group]}
                </span>
                {members.map(([row, i]) => (
                  <div
                    key={`${row.href}-${row.key ?? row.label}`}
                    id={`lt-palette-${i}`}
                    role="option"
                    aria-selected={i === active}
                    className="lt-palette-row"
                    onMouseMove={() => setAt(i)}
                    onClick={() => go(row)}
                  >
                    {group === "projects" && <Logo slug={row.href.replace(/^\/p\//, "")} title={row.label} size="md" tone={waits(row) ? "amber" : undefined} />}
                    {row.key && <span className="cor-key">{row.key}</span>}
                    <span className="lt-palette-label">{row.label}</span>
                    {row.keys ? <kbd className="lt-kbd">{row.keys}</kbd> : <span className={waits(row) ? "lt-cap amber" : "lt-cap"}>{row.hint}</span>}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <p className="lt-palette-foot">
          <span className="cor-cap">↑↓ moverse · ↵ abrir · g c · g i · g s ir · i idea · j k por la página</span>
          <span className="lt-cap">Solo te mueve. Nada aquí actúa sobre Plania.</span>
        </p>
      </div>
    </div>
  );
}
