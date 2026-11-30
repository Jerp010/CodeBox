/**
 * Alt+C4 Phase 3 checker tests: every variant's starting and reference edit,
 * supported equivalents, unsupported syntax, parser bounds, range behavior and
 * internal failure handling.
 *
 * Build first: npm run altc4:server:build
 * The checker is pure and never runs the submitted text.
 *
 * Run: node --test tests/altc4/checker.test.cjs
 */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const { puzzles } = require('../../dist-server/games/altc4/data/puzzles.js');
const { checkPanel } = require('../../dist-server/games/altc4/server/checker.js');

function editsFor(panel, text) {
  return { [panel.slots[0].slotId]: text };
}

function verdict(panel, text) {
  return checkPanel(panel, editsFor(panel, text)).category;
}

test('every starting edit is incorrect and every reference edit is correct', () => {
  for (const panel of puzzles) {
    const slot = panel.slots[0];
    assert.equal(checkPanel(panel, editsFor(panel, slot.initialEdit)).category, 'incorrect', `${panel.panelId} starting edit`);
    assert.equal(checkPanel(panel, editsFor(panel, panel.referenceEdits.edit)).category, 'correct', `${panel.panelId} reference`);
  }
});

test('supported equivalent edits pass for every variant', () => {
  for (const panel of puzzles) {
    const slot = panel.slots[0];
    const reference = panel.referenceEdits.edit;
    // Operator slots ignore surrounding whitespace; expression slots also
    // accept redundant parentheses and no spaces between tokens.
    const equivalent = slot.grammar === 'expression' ? `(${reference})` : `  ${reference}  `;
    assert.equal(verdict(panel, equivalent), 'correct', `${panel.panelId} equivalent ${equivalent}`);
    if (slot.grammar === 'expression') {
      assert.equal(verdict(panel, reference.replace(/\s+/g, '')), 'correct', `${panel.panelId} compact`);
    }
  }
});

test('commutative and parenthesized expressions are accepted where authored', () => {
  const byId = new Map(puzzles.map((panel) => [panel.panelId, panel]));
  // P15-B adds i + 1; reversing the addition is the same supported expression.
  assert.equal(verdict(byId.get('python-p15-b'), '1 + i'), 'correct');
  assert.equal(verdict(byId.get('java-p15-b'), '1 + i'), 'correct');
  assert.equal(verdict(byId.get('cpp-p15-b'), '(1 + i)'), 'correct');
  // P14-B is n - 1; extra parentheses do not change the parsed tree.
  assert.equal(verdict(byId.get('java-p14-b'), '(n) - 1'), 'correct');
  assert.equal(verdict(byId.get('cpp-p08-b'), '(n - 1)'), 'correct');
});

test('P15 rejects edits that only match the existing n=0 and n=4 examples', () => {
  for (const language of ['python', 'java', 'cpp']) {
    for (const [variant, edit] of [['a', '3 - i'], ['b', '4 - i']]) {
      const panel = puzzles.find((candidate) => candidate.panelId === `${language}-p15-${variant}`);
      assert.equal(verdict(panel, edit), 'incorrect', panel.panelId);
    }
  }
});

test('Python P08 supports in-range negative indexes without changing Java or C++', () => {
  const byId = new Map(puzzles.map((panel) => [panel.panelId, panel]));
  assert.equal(verdict(byId.get('python-p08-b'), 'n - n - 1'), 'correct');
  assert.equal(verdict(byId.get('python-p08-a'), 'n - n - n'), 'correct');
  assert.equal(verdict(byId.get('python-p08-b'), 'n - n - n - 1'), 'incorrect');
  for (const language of ['java', 'cpp']) {
    assert.equal(verdict(byId.get(`${language}-p08-b`), 'n - n - 1'), 'incorrect');
  }
});

test('operator slots reject line breaks and accept spaces and tabs', () => {
  for (const panel of puzzles.filter((candidate) => candidate.slots[0].grammar !== 'expression')) {
    const reference = panel.referenceEdits.edit;
    assert.equal(verdict(panel, `\t ${reference} \t`), 'correct', panel.panelId);
    for (const whitespace of ['\n', '\r', '\u00a0']) {
      assert.equal(verdict(panel, `${whitespace}${reference}`), 'unsupported_edit', panel.panelId);
      assert.equal(verdict(panel, `${reference}${whitespace}`), 'unsupported_edit', panel.panelId);
    }
  }
});

test('unsupported syntax is reported separately from a wrong answer', () => {
  for (const panel of puzzles) {
    const slot = panel.slots[0];
    const cases =
      slot.grammar === 'comparison'
        ? ['===', '=<', 'and', '== 0', '']
        : slot.grammar === 'arithmeticOperator'
          ? ['**', '//', 'plus', '']
          : ['values[0]', 'm + 1', '01', '10001', '1\n+ 2', '', 'i * 2'];
    for (const text of cases) {
      assert.equal(verdict(panel, text), 'unsupported_edit', `${panel.panelId} should reject ${JSON.stringify(text)}`);
    }
  }
});

test('parser bounds reject deep nesting, long slots and malformed slot sets', () => {
  const panel = puzzles.find((candidate) => candidate.panelId === 'python-p15-a');
  const deep = '('.repeat(20) + 'i' + ')'.repeat(20);
  assert.equal(verdict(panel, deep), 'unsupported_edit');

  const long = 'i + '.repeat(70) + 'i'; // more than 128 tokens
  assert.equal(verdict(panel, long), 'unsupported_edit');

  const oversized = 'i'.repeat(1025);
  assert.equal(verdict(panel, oversized), 'unsupported_edit');

  assert.equal(checkPanel(panel, {}).category, 'unsupported_edit');
  assert.equal(checkPanel(panel, { edit: 'i', extra: 'i' }).category, 'unsupported_edit');
  assert.equal(checkPanel(panel, { edit: 5 }).category, 'unsupported_edit');
});

test('supported edits that index outside the modeled array are incorrect, not failures', () => {
  const byId = new Map(puzzles.map((panel) => [panel.panelId, panel]));
  for (const panelId of ['python-p08-a', 'java-p08-b', 'cpp-p08-a']) {
    const panel = byId.get(panelId);
    assert.equal(verdict(panel, 'n'), 'incorrect', `${panelId} index n`);
    assert.equal(verdict(panel, 'n + 1'), 'incorrect', `${panelId} index n + 1`);
  }
  // P14's negative bound runs zero iterations; one past the end is out of range.
  assert.equal(verdict(byId.get('java-p14-b'), 'n - 1'), 'correct');
  assert.equal(verdict(byId.get('java-p14-a'), 'n + 1'), 'incorrect');
  assert.equal(verdict(byId.get('java-p14-b'), 'n - 2'), 'incorrect');
});

test('unknown behavior models and broken authored fixtures are checker failures', () => {
  const panel = puzzles.find((candidate) => candidate.panelId === 'python-p01-a');
  const reference = editsFor(panel, panel.referenceEdits.edit);
  assert.equal(checkPanel({ ...panel, validationKind: 'python:P99' }, reference).category, 'checker_failure');
  assert.equal(checkPanel({ ...panel, fixtures: [] }, reference).category, 'correct', 'no fixtures is a catalog concern');
  assert.equal(
    checkPanel({ ...panel, fixtures: [{ input: {}, expected: 5 }] }, reference).category,
    'checker_failure',
    'missing fixture input must not become a lost chance',
  );
  assert.equal(
    checkPanel({ ...panel, fixtures: [{ input: { a: 2, b: 3 }, expected: true }] }, reference).category,
    'checker_failure',
    'fixture result type mismatch is an authoring error',
  );
});
