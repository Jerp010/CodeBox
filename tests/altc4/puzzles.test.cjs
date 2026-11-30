/**
 * Alt+C4 Phase 3 catalog tests: coverage, selection and role projections.
 *
 * Build first: npm run altc4:server:build
 * These modules are server-only; private answers must never appear in a
 * projection or in any frontend bundle.
 *
 * Run: node --test tests/altc4/puzzles.test.cjs
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { puzzles } = require('../../dist-server/games/altc4/data/puzzles.js');
const {
  CatalogError,
  CONCEPTS_PER_LANGUAGE,
  programmerPanelView,
  publicPanelView,
  selectPanels,
  specHolderPanelView,
  validateLanguageCatalog,
} = require('../../dist-server/games/altc4/server/puzzles.js');
const { LobbyError, LobbyRegistry } = require('../../dist-server/games/altc4/server/lobby.js');

const LANGUAGES = ['java', 'cpp', 'python'];

test('each language has 20 concepts with A/B variants, 15 easy and 5 moderate', () => {
  for (const language of LANGUAGES) {
    assert.deepEqual(validateLanguageCatalog(language), [], `${language} catalog must be valid`);
    const entries = puzzles.filter((panel) => panel.language === language);
    assert.equal(entries.length, CONCEPTS_PER_LANGUAGE * 2, `${language} needs 40 variants`);
    assert.equal(new Set(entries.map((panel) => panel.panelId)).size, entries.length);

    const byConcept = new Map();
    for (const panel of entries) {
      assert.match(panel.panelId, new RegExp(`^${language}-p\\d{2}-[ab]$`));
      assert.equal(panel.validationKind, `${language}:${panel.conceptId}`);
      // The editable marker must be the only replaceable part of the template.
      const slot = panel.slots[0];
      assert.equal(panel.template.split(`[[${slot.slotId}]]`).length, 2, panel.panelId);
      assert.ok(panel.fixtures.length >= 2, panel.panelId);
      assert.notEqual(slot.initialEdit, panel.referenceEdits.edit, panel.panelId);
      const variants = byConcept.get(panel.conceptId) || [];
      variants.push(panel);
      byConcept.set(panel.conceptId, variants);
    }
    assert.equal(byConcept.size, CONCEPTS_PER_LANGUAGE);
    assert.equal([...byConcept.values()].filter(([panel]) => panel.difficulty === 'easy').length, 15);
    assert.equal([...byConcept.values()].filter(([panel]) => panel.difficulty === 'moderate').length, 5);
  }
});

test('selectPanels picks distinct concepts and only the requested language for counts 2-5', () => {
  for (const language of LANGUAGES) {
    for (let count = 2; count <= 5; count += 1) {
      const selected = selectPanels(language, count);
      assert.equal(selected.length, count, `${language} x${count}`);
      assert.equal(new Set(selected.map((panel) => panel.conceptId)).size, count, 'one variant per concept');
      assert.ok(selected.every((panel) => panel.language === language), 'language is respected');
      // Every selected definition is a complete authored panel.
      assert.ok(selected.every((panel) => panel.referenceEdits.edit && panel.fixtures.length));
    }
  }
});

test('selection is rejectable when the catalog cannot satisfy the round', () => {
  const broken = puzzles.map((panel) =>
    panel.language === 'java' && panel.panelId === 'java-p02-a'
      ? { ...panel, template: panel.template.replace('[[edit]]', '[[other]]') }
      : panel,
  );
  assert.ok(validateLanguageCatalog('java', broken).some((problem) => problem.includes('marker')));
  assert.throws(() => selectPanels('java', 2, Math.random, broken), CatalogError);
  assert.throws(() => selectPanels('python', 21, Math.random, broken), CatalogError);
});

test('role projections select fields explicitly and omit every secret', () => {
  for (const panel of puzzles) {
    const publicView = publicPanelView(panel);
    assert.deepEqual(Object.keys(publicView).sort(), ['difficulty', 'language', 'manualId', 'panelId', 'title']);
    // Manual IDs are derived from the concept and variant, not the full panel ID.
    assert.equal(publicView.manualId, `${panel.conceptId}-${panel.variant}`);
    assert.equal(JSON.stringify(publicView).includes(panel.brief), false);

    const spec = specHolderPanelView(panel);
    assert.equal(spec.brief, panel.brief);
    assert.deepEqual([...spec.checklist], [...panel.checklist]);
    // The Spec Holder never sees code, references or fixtures.
    assert.equal('template' in spec, false);
    assert.equal('slots' in spec, false);
    assert.equal('referenceEdits' in spec, false);
    assert.equal('fixtures' in spec, false);
    assert.equal('originalBugExplanation' in spec, false);

    const programmer = programmerPanelView(panel);
    assert.equal(programmer.template, panel.template);
    assert.deepEqual(
      programmer.slots.map((slot) => slot.slotId),
      panel.slots.map((slot) => slot.slotId),
    );
    // The Programmer never receives the manual, answers or expected results.
    assert.equal('brief' in programmer, false);
    assert.equal('checklist' in programmer, false);
    assert.equal('referenceEdits' in programmer, false);
    assert.equal('fixtures' in programmer, false);
    assert.equal('originalBugExplanation' in programmer, false);
    const wire = JSON.stringify(programmer);
    assert.equal(wire.includes(panel.referenceEdits.edit) && panel.referenceEdits.edit.length > 2, false);
  }
});

test('manual sheets give plain-language inputs and examples for scalar, array and A/B puzzles', () => {
  const byId = new Map(puzzles.map((panel) => [panel.panelId, panel]));
  const manual = (panelId) => specHolderPanelView(byId.get(panelId));

  // Scalar: one reading compared with zero.
  const scalar = manual('java-p02-a');
  assert.equal(scalar.brief, 'Report whether the reading is above zero.');
  assert.deepEqual([...scalar.checklist], [
    "Inputs: One reading. It can be negative, but it doesn't have decimals.",
    'Examples: A reading of 3 is above zero, so the answer is true. A reading of 0 is not above zero, so the answer is false.',
  ]);

  // Array: the first of several readings.
  const array = manual('python-p08-a');
  assert.equal(array.brief, 'Return the first reading.');
  assert.deepEqual([...array.checklist], [
    'Inputs: An array with at least one reading. Readings can be negative.',
    'Examples: For readings 4, 7, 9, the first reading is 4. For a single reading 5, the first reading is 5.',
  ]);

  // A/B pair: same inputs, different rule and correct outputs.
  const pairA = manual('cpp-p01-a');
  const pairB = manual('cpp-p01-b');
  assert.equal(pairA.checklist[0], pairB.checklist[0]);
  assert.equal(pairA.brief, 'Combine both readings by addition.');
  assert.equal(pairB.brief, 'Find the first reading minus the second.');
  assert.equal(pairA.checklist[1], 'Examples: Add 2 and 3 to get 5. Add -2 and 5 to get 3.');
  assert.equal(pairB.checklist[1], 'Examples: Take 3 away from 2 to get -1. Take 5 away from -2 to get -7.');

  // Every sheet keeps the two-part manual payload and never exposes fixtures.
  for (const panel of puzzles) {
    const spec = specHolderPanelView(panel);
    assert.equal(spec.checklist.length, 2, panel.panelId);
    assert.match(spec.checklist[0], /^Inputs: \S/, panel.panelId);
    assert.match(spec.checklist[1], /^Examples: \S/, panel.panelId);
    assert.equal('fixtures' in spec, false, panel.panelId);
    assert.equal('referenceEdits' in spec, false, panel.panelId);
  }
});

test('a broken catalog leaves the lobby unstarted', () => {
  const broken = puzzles.filter((panel) => panel.language === 'java' && panel.conceptId !== 'P01');
  let counter = 0;
  const registry = new LobbyRegistry({
    roomId: () => 'room-1',
    participantId: () => `participant-${++counter}`,
    joinCode: () => 'ABC234',
    resumeToken: () => `token-${'x'.repeat(40)}-${counter}`,
    choosePlayerRoles: () => ['specHolder', 'programmer'],
    baseUrl: 'http://localhost:3000',
    catalog: broken,
  });
  const host = registry.createRoom('Host');
  registry.joinRoom('ABC234', 'Spec');
  registry.joinRoom('ABC234', 'Programmer');
  const players = registry.getState(host.roomId).participants.filter((p) => p.slot === 'player');
  // Bind both players so the start gate can pass; hosts are bound on create.
  registry.bindSocket(host.participantId, 'host-socket');
  for (const player of players) {
    registry.bindSocket(player.participantId, `socket-${player.participantId}`);
    registry.setReady(player.participantId, true);
  }

  assert.throws(
    () => registry.startRound(host.participantId),
    (error) => error instanceof LobbyError && error.code === 'not_joinable' && error.message === 'catalog_unavailable',
  );
  const state = registry.getState(host.roomId);
  assert.equal(state.phase, 'lobby', 'failed preparation must not enter inRound');
  assert.equal(state.round, null, 'failed preparation must not advance the round');
  assert.equal(state.canStart, true, 'the room must still be startable after fixing content');
});
