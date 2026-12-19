/**
 * The rail's columns and an idea's stages, without zod, for code that runs in the browser: importing them
 * from the contract would ship the whole schema library to the screen. `satisfies` fails the typecheck, and
 * `stages.test.ts` the test run, the moment these stop matching the contract.
 */
import type { IDEA_STAGES as CONTRACT_IDEA_STAGES, RAIL_COLUMNS as CONTRACT_RAIL_COLUMNS } from "@/contract/light-contract";

export const RAIL_COLUMNS = ["idea", "research", "design", "plan", "list", "build", "review"] as const satisfies typeof CONTRACT_RAIL_COLUMNS;
export const IDEA_STAGES = ["idea", "research", "design", "planning", "ready"] as const satisfies typeof CONTRACT_IDEA_STAGES;
