import type { ProjectData } from "@/contract/light-contract";
import { IDEA_STAGES, RAIL_COLUMNS } from "./stages";

export type RailColumn = (typeof RAIL_COLUMNS)[number];
export type RailColumns = ProjectData["rail"]["columns"];

export const RAIL_LABELS: Record<RailColumn, string> = {
  idea: "Idea",
  research: "Investigación",
  design: "Diseño",
  plan: "Plan",
  list: "Lista",
  build: "Construcción",
  review: "Revisión",
};

export const IDEA_STAGE_LABELS: Record<(typeof IDEA_STAGES)[number], string> = {
  idea: "Idea",
  research: "Investigación",
  design: "Diseño",
  planning: "Plan",
  ready: "Lista",
};

/** The rightmost column with something in it (or in progress): the phone card shows only this one. */
export function furthestColumn(columns: RailColumns): RailColumn | null {
  for (let i = RAIL_COLUMNS.length - 1; i >= 0; i--) {
    const c = RAIL_COLUMNS[i];
    if (columns[c].count > 0 || columns[c].in_progress) return c;
  }
  return null;
}

/** What the owner does with each kind of thing that waits on them, as Plania words it. */
export const TE_TOCA_VERBS: Record<ProjectData["te_toca"]["items"][number]["kind"], string> = {
  question: "Responder",
  plan: "Aprobar plan",
  delivery: "Aceptar",
  step: "Hacer un paso",
};
