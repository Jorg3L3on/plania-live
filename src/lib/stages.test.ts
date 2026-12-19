import { describe, expect, it } from "vitest";
import { IDEA_STAGES as CONTRACT_IDEA_STAGES, RAIL_COLUMNS as CONTRACT_RAIL_COLUMNS } from "@/contract/light-contract";
import { IDEA_STAGES, RAIL_COLUMNS } from "./stages";

describe("stages", () => {
  it("are the contract's, in the contract's order", () => {
    expect(RAIL_COLUMNS).toEqual(CONTRACT_RAIL_COLUMNS);
    expect(IDEA_STAGES).toEqual(CONTRACT_IDEA_STAGES);
  });
});
