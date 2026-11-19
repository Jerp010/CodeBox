import type { PuzzleDefinition } from "./types";
import { pythonPuzzles } from "./python-catalog";

// Keep existing imports working while definitions live in their focused modules.
export type {
  EditSlot,
  SumTwoValuesFixture,
  PuzzleFixture,
  PuzzleDefinition,
} from "./types";

export { pythonPuzzles } from "./python-catalog";
//export { javaSumPanel, javaMissingReadingPanel } from "./java";
//export { cppSumPanel, cppMissingReadingPanel } from "./cpp";

// Server-only catalog: add each language’s array here when its puzzles exist.
// shortcut: Python content only; add Java and C++ before enabling round selection.
export const puzzles: readonly PuzzleDefinition[] = [...pythonPuzzles]; // [...pythonPuzzles, ...javaPuzzles, ...cppPuzzles];
