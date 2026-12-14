import { describe, expect, it } from "vitest";
import { RAIL_COLUMNS } from "@/contract/light-contract";
import { furthestColumn, type RailColumns } from "./rail";

function rail(filled: Partial<Record<keyof RailColumns, { count?: number; in_progress?: boolean }>>): RailColumns {
  return Object.fromEntries(
    RAIL_COLUMNS.map((c) => [c, { count: filled[c]?.count ?? 0, in_progress: filled[c]?.in_progress ?? false }]),
  ) as RailColumns;
}

describe("furthestColumn", () => {
  it("is null for an empty rail", () => {
    expect(furthestColumn(rail({}))).toBeNull();
  });

  it("picks the most advanced column with items", () => {
    expect(furthestColumn(rail({ idea: { count: 3 }, plan: { count: 1 } }))).toBe("plan");
    expect(furthestColumn(rail({ idea: { count: 1 }, review: { count: 2 } }))).toBe("review");
  });

  it("counts an in-progress column even at zero", () => {
    expect(furthestColumn(rail({ idea: { count: 1 }, build: { in_progress: true } }))).toBe("build");
  });
});
