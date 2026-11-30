import type { PuzzleDefinition } from '../data/types';
import type { PuzzleLanguage } from './lobby';
import { puzzles } from '../data/puzzles';

// Server-only module. It turns the private catalog into each role's explicit
// payload, so transport code never spreads a PuzzleDefinition over the wire.

export const CONCEPTS_PER_LANGUAGE = 20;
const VARIANTS = ['A', 'B'] as const;

// Raised when the authored catalog itself is inconsistent. The transport turns
// this into a safe protocol error; it is never a verdict about a player's edit.
export class CatalogError extends Error {
  constructor(readonly problem: string) {
    super(problem);
    this.name = 'CatalogError';
  }
}

// These are the only fields every viewer may see: panel identity, readable
// title, language, and the design difficulty shown on the manual.
export interface PublicPanelView {
  panelId: string;
  // Short manual identifier (P01-A) shown next to the full panel ID.
  manualId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
}

// The Spec Holder gets the manual entry but never the code or its repair.
export interface SpecHolderPanelView extends PublicPanelView {
  brief: string;
  checklist: readonly string[];
}

// One editable region as the Programmer experiences it. The starting edit is
// shown so the broken code can be rendered; grammarSummary states what may be
// typed there. Values are not answers: the server checks behavior, not text.
export interface ProgrammerSlotView {
  slotId: string;
  grammar: string;
  grammarSummary: string;
  initialEdit: string;
}

// The Programmer gets locked code and its editable slots, but not the manual.
export interface ProgrammerPanelView extends PublicPanelView {
  template: string;
  slots: readonly ProgrammerSlotView[];
}

// Validate one language's catalog before a round is allowed to start.
// A failure here must leave the lobby unstarted rather than expose partial data.
export function validateLanguageCatalog(language: PuzzleLanguage, catalog: readonly PuzzleDefinition[] = puzzles): string[] {
  const problems: string[] = [];
  const entries = catalog.filter((panel) => panel.language === language);
  const panelIds = new Set<string>();
  const concepts = new Map<string, PuzzleDefinition[]>();

  for (const panel of entries) {
    if (panelIds.has(panel.panelId)) problems.push(`duplicate panelId: ${panel.panelId}`);
    panelIds.add(panel.panelId);
    if (!panel.conceptId) problems.push(`missing conceptId: ${panel.panelId}`);

    const slots = panel.slots.map((slot) => slot.slotId);
    if (new Set(slots).size !== slots.length) problems.push(`duplicate slotId: ${panel.panelId}`);
    for (const slot of panel.slots) {
      const marker = `[[${slot.slotId}]]`;
      // Exactly one marker per slot keeps "which text is editable" unambiguous.
      if (panel.template.split(marker).length !== 2) problems.push(`template marker mismatch: ${panel.panelId}/${slot.slotId}`);
      if (!slot.grammarSummary.trim()) problems.push(`empty grammarSummary: ${panel.panelId}/${slot.slotId}`);
      if (!slot.initialEdit.trim()) problems.push(`empty initialEdit: ${panel.panelId}/${slot.slotId}`);
      if (panel.referenceEdits[slot.slotId] === undefined) problems.push(`missing reference: ${panel.panelId}/${slot.slotId}`);
      if (panel.referenceEdits[slot.slotId] === slot.initialEdit) problems.push(`reference equals starting edit: ${panel.panelId}/${slot.slotId}`);
    }
    const referenceIds = Object.keys(panel.referenceEdits);
    if (referenceIds.length !== slots.length || referenceIds.some((id) => !slots.includes(id))) {
      problems.push(`reference/slot mismatch: ${panel.panelId}`);
    }
    if (!panel.fixtures.length) problems.push(`no fixtures: ${panel.panelId}`);
    if (!panel.originalBugExplanation.trim()) problems.push(`missing bug explanation: ${panel.panelId}`);
    if (!panel.brief.trim() || !panel.checklist.length) problems.push(`missing manual text: ${panel.panelId}`);
    if (panel.validationKind !== `${panel.language}:${panel.conceptId}`) problems.push(`validationKind mismatch: ${panel.panelId}`);

    const variants = concepts.get(panel.conceptId!) ?? [];
    variants.push(panel);
    concepts.set(panel.conceptId!, variants);
  }

  if (concepts.size !== CONCEPTS_PER_LANGUAGE) {
    problems.push(`${language}: expected ${CONCEPTS_PER_LANGUAGE} concepts, found ${concepts.size}`);
  }
  for (const [conceptId, variants] of concepts) {
    const found = variants.map((panel) => panel.variant).sort();
    if (found.length !== 2 || found[0] !== VARIANTS[0] || found[1] !== VARIANTS[1]) {
      problems.push(`${language}/${conceptId}: expected variants A and B`);
    }
    if (new Set(variants.map((panel) => panel.title)).size !== 1) problems.push(`${language}/${conceptId}: titles differ`);
  }
  const easy = [...concepts.values()].filter((variants) => variants[0].difficulty === 'easy').length;
  const moderate = [...concepts.values()].filter((variants) => variants[0].difficulty === 'moderate').length;
  if (easy !== 15 || moderate !== 5) problems.push(`${language}: expected 15 easy and 5 moderate concepts, found ${easy}/${moderate}`);

  return problems;
}

// Choose panelCount distinct concepts, then one variant of each. `random` is
// injected so tests can be deterministic; the room stores the result, so a
// later snapshot or resume reuses these exact panels instead of rerolling.
export function selectPanels(
  language: PuzzleLanguage,
  panelCount: number,
  random: () => number = Math.random,
  catalog: readonly PuzzleDefinition[] = puzzles,
): PuzzleDefinition[] {
  const problems = validateLanguageCatalog(language, catalog);
  if (problems.length) throw new CatalogError(problems[0]);

  const byConcept = new Map<string, PuzzleDefinition[]>();
  for (const panel of catalog) {
    if (panel.language !== language) continue;
    byConcept.set(panel.conceptId!, [...(byConcept.get(panel.conceptId!) ?? []), panel]);
  }
  if (byConcept.size < panelCount) throw new CatalogError(`${language}: not enough concepts`);

  // Fisher-Yates on the concept IDs, bounded by the round's panel count.
  const conceptIds = [...byConcept.keys()];
  for (let i = conceptIds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [conceptIds[i], conceptIds[j]] = [conceptIds[j], conceptIds[i]];
  }
  return conceptIds.slice(0, panelCount).map((conceptId) => {
    const variants = byConcept.get(conceptId)!;
    const variant = variants[Math.floor(random() * variants.length)] ?? variants[0];
    return variant;
  });
}

// Server-derived manual identifier such as `P01-A`. The full panel ID stays
// `java-p01-a`; this short form is what the paper manual and the panel list use.
export function manualIdFor(panel: PuzzleDefinition): string {
  return `${panel.conceptId ?? panel.panelId}-${panel.variant ?? 'A'}`;
}

// The Spec Holder's browsable manual: every entry for the chosen language, not
// just the round's selected panels. Brief and checklist only, never code.
export interface SpecHolderManualEntry {
  manualId: string;
  title: string;
  language: PuzzleLanguage;
  difficulty: 'easy' | 'moderate';
  brief: string;
  checklist: readonly string[];
}

export function manualEntries(language: PuzzleLanguage, catalog: readonly PuzzleDefinition[] = puzzles): SpecHolderManualEntry[] {
  return catalog
    .filter((panel) => panel.language === language)
    .map((panel) => ({
      manualId: manualIdFor(panel),
      title: panel.title,
      language: panel.language,
      difficulty: panel.difficulty ?? 'easy',
      brief: panel.brief,
      checklist: [...panel.checklist],
    }))
    .sort((a, b) => a.manualId.localeCompare(b.manualId));
}

// Select only the public metadata; used for host views and panel summaries.
export function publicPanelView(panel: PuzzleDefinition): PublicPanelView {
  return {
    panelId: panel.panelId,
    manualId: manualIdFor(panel),
    title: panel.title,
    language: panel.language,
    difficulty: panel.difficulty ?? 'easy',
  };
}

// Build the Spec Holder's manual from explicitly listed fields.
export function specHolderPanelView(panel: PuzzleDefinition): SpecHolderPanelView {
  return {
    ...publicPanelView(panel),
    brief: panel.brief,
    checklist: [...panel.checklist],
  };
}

// Build the Programmer's view: locked code plus editable slots, no manual.
export function programmerPanelView(panel: PuzzleDefinition): ProgrammerPanelView {
  return {
    ...publicPanelView(panel),
    template: panel.template,
    slots: panel.slots.map((slot) => ({
      slotId: slot.slotId,
      grammar: slot.grammar,
      grammarSummary: slot.grammarSummary,
      initialEdit: slot.initialEdit,
    })),
  };
}
