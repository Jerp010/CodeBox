import type { PuzzleLanguage } from "../server/lobby";

// Server-only catalog: role views must explicitly select fields before sending data to a player.
export interface EditSlot {
  slotId: string;
  grammar: "expression" | "comparison" | "arithmeticOperator";
  grammarSummary: string;
  allowedAtoms: readonly string[];
  initialEdit: string;
}

// This first behavior model takes exactly two values; other models can add their own fixture types.
export interface SumTwoValuesFixture {
  input: { values: readonly [number, number] };
  expected: number;
}

// A fixture can describe scalar inputs or arrays and a numeric or boolean result.
export interface PuzzleFixture {
  input: Readonly<Record<string, number | readonly number[]>>;
  expected: number | boolean;
}

// Describes authored content; the future checker will interpret its grammar and validation kind.
export interface PuzzleDefinition {
  panelId: string;
  language: PuzzleLanguage;
  conceptId?: string;
  variant?: "A" | "B";
  difficulty?: "easy" | "moderate";
  title: string;
  brief: string;
  checklist: readonly string[];
  template: string;
  slots: readonly EditSlot[];
  validationKind: "sumTwoValues" | `${PuzzleLanguage}:P${string}`;
  referenceEdits: Readonly<Record<string, string>>;
  fixtures: readonly PuzzleFixture[];
  originalBugExplanation: string;
}

