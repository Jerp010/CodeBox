import type { PuzzleLanguage } from "../server/lobby";
export interface EditSlot {
    slotId: string;
    grammar: "expression" | "comparison" | "arithmeticOperator";
    grammarSummary: string;
    allowedAtoms: readonly string[];
    initialEdit: string;
}
export interface SumTwoValuesFixture {
    input: {
        values: readonly [number, number];
    };
    expected: number;
}
export interface PuzzleFixture {
    input: Readonly<Record<string, number | readonly number[]>>;
    expected: number | boolean;
}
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
