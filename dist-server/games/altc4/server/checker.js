"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkPanel = checkPanel;
// Parser bounds keep a hostile edit from turning into unbounded work. They are
// deliberately larger than every authored edit but far below general syntax.
const MAX_SLOT_CHARS = 1024;
const MAX_TOKENS = 128;
const MAX_PAREN_DEPTH = 16;
const MIN_INTEGER = -10_000;
const MAX_INTEGER = 10_000;
// Feedback threshold only; the hard failure budget is enforced after checking.
const HARD_BUDGET_MS = 5_000;
// Thrown for syntax outside this puzzle's enabled productions.
class UnsupportedEditError extends Error {
    reason;
    constructor(reason) {
        super(reason);
        this.reason = reason;
    }
}
// Thrown when a supported edit makes the modeled code index outside its array.
class CandidateOutOfRange extends Error {
}
// Thrown when authored data (not a player edit) is inconsistent.
class InternalCheckerError extends Error {
}
const COMPARISONS = ['==', '!=', '<=', '>=', '<', '>'];
const ARITHMETIC = ['+', '-', '*'];
// Check every slot, then every private fixture. Only a behavior match on all
// fixtures is `correct`; text equality with a reference is never used.
function checkPanel(panel, edits) {
    const startedAt = Date.now();
    try {
        const parsed = parseEdits(panel, edits);
        const results = panel.fixtures.map((fixture) => runFixture(panel, parsed, fixture));
        const correct = results.every((value, index) => sameResult(value, panel.fixtures[index].expected));
        const verdict = correct
            ? { category: 'correct', normalizedMessage: 'correct' }
            : { category: 'incorrect', normalizedMessage: 'incorrect' };
        // A synchronous overrun cannot be interrupted, so it is reported after the
        // fact. The parser/fixture bounds keep that outcome unreachable in practice.
        return Date.now() - startedAt > HARD_BUDGET_MS
            ? { category: 'checker_failure', normalizedMessage: 'checker_failure:time_budget' }
            : verdict;
    }
    catch (error) {
        if (error instanceof UnsupportedEditError) {
            return { category: 'unsupported_edit', normalizedMessage: `unsupported_edit:${error.reason}` };
        }
        if (error instanceof CandidateOutOfRange) {
            // The edit is supported but the modeled program reads outside the array.
            return { category: 'incorrect', normalizedMessage: 'incorrect:out_of_range' };
        }
        // Unknown validation kind, malformed fixture or unexpected exception.
        return { category: 'checker_failure', normalizedMessage: 'checker_failure' };
    }
}
// Confirm the edit set matches the panel's slots exactly, then parse each one
// according to its declared grammar. Missing or extra slots are unsupported.
function parseEdits(panel, edits) {
    const slotIds = panel.slots.map((slot) => slot.slotId);
    const editIds = Object.keys(edits);
    if (editIds.length !== slotIds.length || editIds.some((id) => !slotIds.includes(id))) {
        throw new UnsupportedEditError('slot_set_mismatch');
    }
    const parsed = new Map();
    for (const slot of panel.slots) {
        const text = edits[slot.slotId];
        if (typeof text !== 'string' || text.length > MAX_SLOT_CHARS)
            throw new UnsupportedEditError('slot_text_size');
        if (slot.grammar === 'comparison') {
            parsed.set(slot.slotId, { kind: 'comparison', op: parseComparison(text) });
        }
        else if (slot.grammar === 'arithmeticOperator') {
            parsed.set(slot.slotId, { kind: 'arithmetic', op: parseArithmetic(text) });
        }
        else {
            parsed.set(slot.slotId, { kind: 'expression', ast: parseExpression(text, slot.allowedAtoms) });
        }
    }
    return parsed;
}
// An operator slot holds exactly one listed operator; spaces around it are fine.
function parseComparison(text) {
    if (/[^\S \t]/.test(text))
        throw new UnsupportedEditError('comparison_operator');
    const trimmed = text.trim();
    if (!COMPARISONS.includes(trimmed))
        throw new UnsupportedEditError('comparison_operator');
    return trimmed;
}
function parseArithmetic(text) {
    if (/[^\S \t]/.test(text))
        throw new UnsupportedEditError('arithmetic_operator');
    const trimmed = text.trim();
    if (!ARITHMETIC.includes(trimmed))
        throw new UnsupportedEditError('arithmetic_operator');
    return trimmed;
}
// Grammar (only the productions the authored puzzles use):
//   expr := term (("+" | "-") term)*
//   term := integer | atom | "(" expr ")"
// Atoms are the exact identifiers the slot lists. There is no indexing,
// multiplication, member access, function call or signed literal here.
function parseExpression(text, allowedAtoms) {
    const tokens = tokenize(text, allowedAtoms);
    let position = 0;
    let depth = 0;
    function peek() {
        return tokens[position];
    }
    function take() {
        const token = tokens[position];
        if (!token)
            throw new UnsupportedEditError('unexpected_end');
        position += 1;
        return token;
    }
    function parseExpr() {
        let node = parseTerm();
        while (peek()?.type === 'operator') {
            const op = take().value;
            node = { kind: 'binary', op, left: node, right: parseTerm() };
        }
        return node;
    }
    function parseTerm() {
        const token = take();
        if (token.type === 'integer')
            return { kind: 'integer', value: Number(token.value) };
        if (token.type === 'atom')
            return { kind: 'atom', name: token.value };
        if (token.type === 'lparen') {
            depth += 1;
            if (depth > MAX_PAREN_DEPTH)
                throw new UnsupportedEditError('parenthesis_depth');
            const inner = parseExpr();
            if (take().type !== 'rparen')
                throw new UnsupportedEditError('expected_closing_parenthesis');
            depth -= 1;
            return inner;
        }
        throw new UnsupportedEditError('expected_term');
    }
    const ast = parseExpr();
    if (position !== tokens.length)
        throw new UnsupportedEditError('trailing_tokens');
    return ast;
}
// Split one slot into the small token set. Newlines and other whitespace are
// rejected so an edit cannot smuggle in new statements or indentation changes.
function tokenize(text, allowedAtoms) {
    const tokens = [];
    let i = 0;
    while (i < text.length) {
        const char = text[i];
        if (char === ' ' || char === '\t') {
            i += 1;
            continue;
        }
        if (char === '(' || char === ')') {
            tokens.push({ type: char === '(' ? 'lparen' : 'rparen', value: char });
            i += 1;
        }
        else if (char === '+' || char === '-') {
            tokens.push({ type: 'operator', value: char });
            i += 1;
        }
        else if (char >= '0' && char <= '9') {
            let end = i;
            while (end < text.length && text[end] >= '0' && text[end] <= '9')
                end += 1;
            const literal = text.slice(i, end);
            // "0" and [1-9][0-9]* only: no leading zeros, signs, suffixes or hex.
            if (literal.length > 1 && literal[0] === '0')
                throw new UnsupportedEditError('leading_zero');
            const value = Number(literal);
            if (!Number.isSafeInteger(value) || value > MAX_INTEGER)
                throw new UnsupportedEditError('integer_out_of_domain');
            tokens.push({ type: 'integer', value: literal });
            i = end;
        }
        else if (/[A-Za-z_]/.test(char)) {
            let end = i;
            while (end < text.length && /[A-Za-z0-9_]/.test(text[end]))
                end += 1;
            const name = text.slice(i, end);
            if (!allowedAtoms.includes(name))
                throw new UnsupportedEditError('unknown_atom');
            tokens.push({ type: 'atom', value: name });
            i = end;
        }
        else {
            throw new UnsupportedEditError('unsupported_token');
        }
        if (tokens.length > MAX_TOKENS)
            throw new UnsupportedEditError('too_many_tokens');
    }
    if (!tokens.length)
        throw new UnsupportedEditError('empty_edit');
    return tokens;
}
// Evaluate the parsed expression against trusted fixture values (n or i).
function evaluateExpression(node, env) {
    if (node.kind === 'integer')
        return node.value;
    if (node.kind === 'atom') {
        const value = env[node.name];
        if (value === undefined)
            throw new InternalCheckerError(`missing atom ${node.name}`);
        return value;
    }
    const left = evaluateExpression(node.left, env);
    const right = evaluateExpression(node.right, env);
    const value = node.op === '+' ? left + right : left - right;
    if (value < MIN_INTEGER || value > MAX_INTEGER)
        throw new UnsupportedEditError('value_out_of_domain');
    return value;
}
// Trusted fixture inputs come from the catalog, not from a submission.
function numberInput(fixture, name) {
    const value = fixture.input[name];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_INTEGER || value > MAX_INTEGER) {
        throw new InternalCheckerError(`fixture input ${name}`);
    }
    return value;
}
function arrayInput(fixture, name) {
    const value = fixture.input[name];
    if (!Array.isArray(value) || value.length > 100 || value.some((item) => !Number.isInteger(item) || item < MIN_INTEGER || item > MAX_INTEGER)) {
        throw new InternalCheckerError(`fixture array ${name}`);
    }
    return value;
}
function operatorSlot(parsed, id) {
    const slot = parsed.get(id);
    if (!slot || slot.kind !== 'comparison')
        throw new InternalCheckerError(`expected comparison slot ${id}`);
    return slot.op;
}
function arithmeticSlot(parsed, id) {
    const slot = parsed.get(id);
    if (!slot || slot.kind !== 'arithmetic')
        throw new InternalCheckerError(`expected arithmetic slot ${id}`);
    return slot.op;
}
function expressionSlot(parsed, id, env) {
    const slot = parsed.get(id);
    if (!slot || slot.kind !== 'expression')
        throw new InternalCheckerError(`expected expression slot ${id}`);
    return evaluateExpression(slot.ast, env);
}
function compare(left, op, right) {
    switch (op) {
        case '==': return left === right;
        case '!=': return left !== right;
        case '<': return left < right;
        case '<=': return left <= right;
        case '>': return left > right;
        case '>=': return left >= right;
    }
}
// The authored behavior models. Each one mirrors the locked template using
// ordinary JavaScript numbers on the declared small integer domain; it does not
// stand in for all Java/C++/Python semantics. validationKind names the model.
function runFixture(panel, parsed, fixture) {
    const concept = panel.validationKind.split(':')[1];
    const values = () => arrayInput(fixture, 'values');
    switch (concept) {
        case 'P01': {
            const a = numberInput(fixture, 'a');
            const b = numberInput(fixture, 'b');
            const op = arithmeticSlot(parsed, 'edit');
            return op === '+' ? a + b : op === '-' ? a - b : a * b;
        }
        case 'P02': return compare(numberInput(fixture, 'x'), operatorSlot(parsed, 'edit'), 0);
        case 'P03': return compare(numberInput(fixture, 'x'), operatorSlot(parsed, 'edit'), 10);
        case 'P04':
        case 'P05': return compare(numberInput(fixture, 'a'), operatorSlot(parsed, 'edit'), numberInput(fixture, 'b'));
        case 'P06': return compare(numberInput(fixture, 'a') + numberInput(fixture, 'b'), operatorSlot(parsed, 'edit'), numberInput(fixture, 'target'));
        case 'P07': return compare(numberInput(fixture, 'x') % 2, operatorSlot(parsed, 'edit'), 0);
        case 'P08': {
            const list = values();
            const index = expressionSlot(parsed, 'edit', { n: list.length });
            // Python counts negative indexes from the end; Java and C++ do not.
            const resolvedIndex = panel.language === 'python' && index < 0 ? list.length + index : index;
            if (resolvedIndex < 0 || resolvedIndex >= list.length)
                throw new CandidateOutOfRange();
            return list[resolvedIndex];
        }
        case 'P09':
        case 'P10': {
            const op = operatorSlot(parsed, 'edit');
            return values().filter((value) => compare(value, op, 0)).length;
        }
        case 'P11': {
            const list = values();
            if (!list.length)
                throw new InternalCheckerError('P11 needs a nonempty array');
            const op = operatorSlot(parsed, 'edit');
            let best = list[0];
            for (let i = 1; i < list.length; i += 1)
                if (compare(list[i], op, best))
                    best = list[i];
            return best;
        }
        case 'P12': {
            const op = operatorSlot(parsed, 'edit');
            const target = numberInput(fixture, 'target');
            return values().some((value) => compare(value, op, target));
        }
        case 'P13': {
            const a = numberInput(fixture, 'a');
            const b = numberInput(fixture, 'b');
            const c = numberInput(fixture, 'c');
            return compare(a, operatorSlot(parsed, 'edit'), b) && b !== c && a !== c;
        }
        case 'P14': {
            const list = values();
            // A negative bound runs zero iterations in all three template languages;
            // a bound beyond the array would read out of range.
            const bound = expressionSlot(parsed, 'edit', { n: list.length });
            if (bound > list.length)
                throw new CandidateOutOfRange();
            let total = 0;
            for (let i = 0; i < bound; i += 1)
                total += list[i];
            return total;
        }
        case 'P15': {
            const n = numberInput(fixture, 'n');
            if (n < 0 || n > 100)
                throw new InternalCheckerError('P15 n out of range');
            let total = 0;
            for (let i = 0; i < n; i += 1)
                total += expressionSlot(parsed, 'edit', { i });
            return total;
        }
        case 'P16': {
            const list = values();
            const n = list.length;
            const op = operatorSlot(parsed, 'edit');
            for (let i = 0; i < Math.trunc(n / 2); i += 1)
                if (compare(list[i], op, list[n - 1 - i]))
                    return false;
            return true;
        }
        case 'P17': {
            const list = values();
            const op = operatorSlot(parsed, 'edit');
            for (let i = 1; i < list.length; i += 1)
                if (compare(list[i], op, list[i - 1]))
                    return true;
            return false;
        }
        case 'P18': {
            const list = values();
            const op = operatorSlot(parsed, 'edit');
            for (let i = 1; i < list.length; i += 1)
                if (compare(list[i], op, list[i - 1]))
                    return false;
            return true;
        }
        case 'P19': {
            const list = values();
            const op = operatorSlot(parsed, 'edit');
            let run = 0;
            let best = 0;
            for (const value of list) {
                if (compare(value, op, 0)) {
                    run += 1;
                    if (run > best)
                        best = run;
                }
                else {
                    run = 0;
                }
            }
            return best;
        }
        case 'P20': {
            const list = values();
            const op = operatorSlot(parsed, 'edit');
            const target = numberInput(fixture, 'target');
            for (let i = 0; i < list.length; i += 1) {
                for (let j = i + 1; j < list.length; j += 1) {
                    if (compare(list[i] + list[j], op, target))
                        return true;
                }
            }
            return false;
        }
        default:
            throw new InternalCheckerError(`unknown validation model ${panel.validationKind}`);
    }
}
// Reject a model/fixture mismatch instead of reporting a lucky wrong answer.
function sameResult(actual, expected) {
    if (typeof actual !== typeof expected)
        throw new InternalCheckerError('fixture result type');
    return actual === expected;
}
