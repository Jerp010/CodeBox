import type { PuzzleDefinition } from "./types";
import { pythonPuzzles } from "./python-catalog";
import { javaPuzzles } from "./java-catalog";
import { cppPuzzles } from "./cpp-catalog";

// Keep existing imports working while definitions live in their focused modules.
export type {
  EditSlot,
  SumTwoValuesFixture,
  PuzzleFixture,
  PuzzleDefinition,
} from "./types";

export { pythonPuzzles } from "./python-catalog";
export { javaPuzzles } from "./java-catalog";
export { cppPuzzles } from "./cpp-catalog";

// Server-only catalog: one collection for selection and validation.
// Each language contributes 20 concepts with their A and B variants.
// Never import this module from the frontend; it contains private answers.
export const puzzles: readonly PuzzleDefinition[] = [
  ...pythonPuzzles,
  ...javaPuzzles,
  ...cppPuzzles,
];
