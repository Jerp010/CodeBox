import type { PuzzleDefinition } from '../data/types';
export type CheckCategory = 'correct' | 'incorrect' | 'unsupported_edit' | 'checker_failure';
export interface CheckerVerdict {
    category: CheckCategory;
    normalizedMessage: string;
}
export declare function checkPanel(panel: PuzzleDefinition, edits: Record<string, string>): CheckerVerdict;
