import { IDEA_STAGES, RAIL_COLUMNS, type ProjectData } from "@/contract/light-contract";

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
