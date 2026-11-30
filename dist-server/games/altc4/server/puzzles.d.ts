import type { PuzzleDefinition } from '../data/types';
import type { PuzzleLanguage } from './lobby';
export declare const CONCEPTS_PER_LANGUAGE = 20;
export declare class CatalogError extends Error {
    readonly problem: string;
    constructor(problem: string);
}
export interface PublicPanelView {
    panelId: string;
    manualId: string;
    title: string;
    language: PuzzleLanguage;
    difficulty: 'easy' | 'moderate';
}
export interface SpecHolderPanelView extends PublicPanelView {
    brief: string;
    checklist: readonly string[];
}
export interface ProgrammerSlotView {
    slotId: string;
    grammar: string;
    grammarSummary: string;
    initialEdit: string;
}
export interface ProgrammerPanelView extends PublicPanelView {
    template: string;
    slots: readonly ProgrammerSlotView[];
}
export declare function validateLanguageCatalog(language: PuzzleLanguage, catalog?: readonly PuzzleDefinition[]): string[];
export declare function selectPanels(language: PuzzleLanguage, panelCount: number, random?: () => number, catalog?: readonly PuzzleDefinition[]): PuzzleDefinition[];
export declare function manualIdFor(panel: PuzzleDefinition): string;
export interface SpecHolderManualEntry {
    manualId: string;
    title: string;
    language: PuzzleLanguage;
    difficulty: 'easy' | 'moderate';
    brief: string;
    checklist: readonly string[];
}
export declare function manualEntries(language: PuzzleLanguage, catalog?: readonly PuzzleDefinition[]): SpecHolderManualEntry[];
export declare function publicPanelView(panel: PuzzleDefinition): PublicPanelView;
export declare function specHolderPanelView(panel: PuzzleDefinition): SpecHolderPanelView;
export declare function programmerPanelView(panel: PuzzleDefinition): ProgrammerPanelView;
