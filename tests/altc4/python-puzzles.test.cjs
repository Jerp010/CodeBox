'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

// Load the small server-only TypeScript catalog without a separate build step.
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  module._compile(output.outputText, filename);
};
// The combined catalog now holds all three languages; these checks stay
// scoped to the Python content they were written for.
function loadCatalog() {
  return require('../../games/altc4/data/puzzles.ts').puzzles.filter((panel) => panel.language === 'python');
}

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(loadCatalog().filter((panel) => panel.conceptId)));
} else {
test('Python catalog has 20 distinct concepts with two variants each', () => {
  const entries = loadCatalog().filter((panel) => panel.conceptId);
  assert.equal(entries.length, 40);
  assert.equal(new Set(entries.map((p) => p.panelId)).size, 40);
  const concepts = new Map();
  for (const panel of entries) {
    assert.equal(panel.language, 'python');
    assert.ok(panel.brief && panel.checklist.length > 0);
    assert.match(panel.panelId, /^python-p\d{2}-[ab]$/);
    const variants = concepts.get(panel.conceptId) || [];
    variants.push(panel);
    concepts.set(panel.conceptId, variants);
  }
  assert.equal(concepts.size, 20);
  for (const variants of concepts.values()) {
    assert.deepEqual(variants.map((p) => p.variant).sort(), ['A', 'B']);
    assert.equal(variants[0].difficulty, variants[1].difficulty);
  }
  assert.equal([...concepts.values()].filter(([p]) => p.difficulty === 'easy').length, 15);
  assert.equal([...concepts.values()].filter(([p]) => p.difficulty === 'moderate').length, 5);
});

test('each authored puzzle has a matching slot and private fixtures', () => {
  const entries = loadCatalog().filter((panel) => panel.conceptId);
  assert.equal(entries.length, 40);
  for (const panel of entries) {
    assert.equal(panel.slots.length, 1, panel.panelId);
    const slot = panel.slots[0];
    assert.equal(panel.template.split(`[[${slot.slotId}]]`).length, 2, panel.panelId);
    assert.ok(panel.referenceEdits[slot.slotId], panel.panelId);
    assert.ok(panel.fixtures.length >= 2, panel.panelId);
    assert.notEqual(slot.initialEdit, panel.referenceEdits[slot.slotId], panel.panelId);
  }
});
}
