// @ts-check

/** @typedef {import('./challenges.js').Challenge} Challenge */

/**
 * @typedef {Object}   TypingProgress
 * @property {number}  correctLength - how many characters match the syntax
 * @property {boolean} hasMistake    - true if typed has a wrong or extra character
 * @property {boolean} complete      - true when typed is exactly the same syntax
 */

/**
 * @typedef {"MATCH" | "INCORRECT_INPUT" | "SYNTAX_ERROR"} SubmissionVerdict
 */

/**
 * @typedef {Object} SubmissionEvaluation
 * @property {SubmissionVerdict} verdict
 * @property {string | null} errorCode
 */

const SUBMISSION_VERDICT = {
    MATCH:           "MATCH",
    INCORRECT_INPUT: "INCORRECT_INPUT",
    SYNTAX_ERROR:    "SYNTAX_ERROR",
};

// Keywords, types, and built-ins whose spelling must match the hint's syntax structure.
const STRUCTURAL_WORDS = new Set([
    // Python
    "for", "while", "if", "else", "elif", "def", "return", "lambda", "in",
    "and", "or", "not", "with", "as", "True", "False", "None", "print",
    "input", "range", "list", "filter", "map", "sum", "len", "int", "set",
    "sorted", "enumerate", "open", "min", "max",
    // JavaScript
    "let", "const", "var", "function", "do", "of", "new", "true", "false",
    "null", "console", "Object", "JSON", "Set", "fetch", "setTimeout",
    // Java
    "public", "static", "void", "boolean", "String", "List", "Map",
    "ArrayList", "HashMap", "Predicate", "Integer", "System", "Arrays",
    // C++
    "bool", "auto", "size_t", "std",
]);

const MULTI_CHAR_OPS = [
    "===", "!==", "...",
    "==", "!=", "<=", ">=", "=>", "->", "::", "<<", ">>",
    "++", "--", "+=", "-=", "*=", "/=", "&&", "||",
];

/** @param {unknown} typed */
function assertTyped(typed) {
    if (typeof typed !== "string") {
        throw new Error(`Invalid input: expected a string, got ${typeof typed}`);
    }
}

/** @param {string} ch */
function isWhitespace(ch) {
    return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

/** @param {string} ch */
function isWordChar(ch) {
    const code = ch.charCodeAt(0);
    return (
        (code >= 48 && code <= 57) ||  // 0-9
        (code >= 65 && code <= 90) ||  // A-Z
        (code >= 97 && code <= 122) || // a-z
        ch === "_"
    );
}

/** @param {string} ch */
function isWordStart(ch) {
    const code = ch.charCodeAt(0);
    return (
        (code >= 65 && code <= 90) ||
        (code >= 97 && code <= 122) ||
        ch === "_"
    );
}

/** @param {string} ch */
function isDigit(ch) {
    const code = ch.charCodeAt(0);
    return code >= 48 && code <= 57;
}

/**
 * Checks whether removing whitespace between `prev` and `next` could fuse
 * separate punctuation characters into a multi-character operator
 * (e.g. `+` + `+` -> `++`, `<` + `<` -> `<<`, `:` + `:` -> `::`).
 *
 * @param {string} prev
 * @param {string} next
 * @returns {boolean}
 */
function canMergeOperators(prev, next) {
    const pair = prev + next;
    for (let i = 0; i < MULTI_CHAR_OPS.length; i++) {
        if (MULTI_CHAR_OPS[i].startsWith(pair)) {
            return true;
        }
    }
    return false;
}

/**
 * Normalizes spacing in a code string so extra/missing spaces around
 * punctuation or operators are ignored, while preserving:
 * - exact contents inside quoted string/char literals (including whitespace & escapes)
 * - a single space between adjacent word characters (e.g. `for i`, `int x`)
 * - a single space when removing it would merge separate operators (e.g. `i+ +`)
 *
 * @param {string} code
 * @returns {string}
 */
function normalizeSpacing(code) {
    const trimmed = code.trim();
    let out = "";
    let i = 0;

    while (i < trimmed.length) {
        const ch = trimmed[i];

        // Preserve string / char literals verbatim, including internal spaces and escapes
        if (ch === '"' || ch === "'") {
            const quote = ch;
            out += ch;
            i++;
            while (i < trimmed.length) {
                if (trimmed[i] === "\\" && i + 1 < trimmed.length) {
                    out += trimmed[i] + trimmed[i + 1];
                    i += 2;
                    continue;
                }
                out += trimmed[i];
                if (trimmed[i] === quote) {
                    i++;
                    break;
                }
                i++;
            }
            continue;
        }

        if (isWhitespace(ch)) {
            while (i < trimmed.length && isWhitespace(trimmed[i])) {
                i++;
            }
            if (out.length > 0 && i < trimmed.length) {
                const prev = out[out.length - 1];
                const next = trimmed[i];
                if ((isWordChar(prev) && isWordChar(next)) || canMergeOperators(prev, next)) {
                    out += " ";
                }
            }
        } else {
            out += ch;
            i++;
        }
    }

    return out;
}

/**
 * Lightweight linear-time tokenizer for syntax validation (< 0.05 ms).
 * Rejects unclosed strings, unbalanced brackets, and multi-char single-quoted
 * literals in Java/C++.
 *
 * @param {string} code
 * @param {string} language
 * @returns {{ ok: boolean, tokens: Array<{ type: "STRING" | "NUMBER" | "WORD" | "PUNCT", value: string }> }}
 */
function tokenizeCode(code, language) {
    /** @type {Array<{ type: "STRING" | "NUMBER" | "WORD" | "PUNCT", value: string }>} */
    const tokens = [];
    /** @type {string[]} */
    const bracketStack = [];
    /** @type {Record<string, string>} */
    const matchingOpen = { ")": "(", "]": "[", "}": "{" };

    let i = 0;
    while (i < code.length) {
        const ch = code[i];

        if (isWhitespace(ch)) {
            i++;
            continue;
        }

        // String / char literals
        if (ch === '"' || ch === "'") {
            const quote = ch;
            let j = i + 1;
            let closed = false;
            let charCount = 0;

            while (j < code.length) {
                if (code[j] === "\\" && j + 1 < code.length) {
                    j += 2;
                    charCount++;
                    continue;
                }
                if (code[j] === quote) {
                    closed = true;
                    j++;
                    break;
                }
                j++;
                charCount++;
            }

            if (!closed) {
                return { ok: false, tokens: [] };
            }

            // Java and C++ single quotes are char literals (must be 1 character)
            if ((language === "java" || language === "cpp") && quote === "'" && charCount !== 1) {
                return { ok: false, tokens: [] };
            }

            tokens.push({ type: "STRING", value: code.slice(i, j) });
            i = j;
            continue;
        }

        // Numbers
        if (isDigit(ch)) {
            let j = i;
            let seenDot = false;
            while (j < code.length) {
                if (isDigit(code[j])) {
                    j++;
                } else if (code[j] === "." && !seenDot && j + 1 < code.length && isDigit(code[j + 1])) {
                    seenDot = true;
                    j++;
                } else {
                    break;
                }
            }
            tokens.push({ type: "NUMBER", value: code.slice(i, j) });
            i = j;
            continue;
        }

        // Words (keywords / identifiers)
        if (isWordStart(ch)) {
            let j = i;
            while (j < code.length && isWordChar(code[j])) {
                j++;
            }
            tokens.push({ type: "WORD", value: code.slice(i, j) });
            i = j;
            continue;
        }

        // Brackets balance check
        if (ch === "(" || ch === "[" || ch === "{") {
            bracketStack.push(ch);
            tokens.push({ type: "PUNCT", value: ch });
            i++;
            continue;
        }

        if (ch === ")" || ch === "]" || ch === "}") {
            if (bracketStack.length === 0 || bracketStack[bracketStack.length - 1] !== matchingOpen[ch]) {
                return { ok: false, tokens: [] };
            }
            bracketStack.pop();
            tokens.push({ type: "PUNCT", value: ch });
            i++;
            continue;
        }

        // Multi-character operators
        let matchedOp = null;
        for (let k = 0; k < MULTI_CHAR_OPS.length; k++) {
            const op = MULTI_CHAR_OPS[k];
            if (code.startsWith(op, i)) {
                matchedOp = op;
                break;
            }
        }

        if (matchedOp) {
            tokens.push({ type: "PUNCT", value: matchedOp });
            i += matchedOp.length;
        } else {
            tokens.push({ type: "PUNCT", value: ch });
            i++;
        }
    }

    if (bracketStack.length > 0) {
        return { ok: false, tokens: [] };
    }

    return { ok: true, tokens };
}

/**
 * Checks whether a WORD token at index `idx` in the expected token list
 * is a structural keyword, type, namespace, or function/method name
 * whose spelling must match exactly.
 *
 * @param {Array<{ type: string, value: string }>} tokens
 * @param {number} idx
 * @returns {boolean}
 */
function isStructuralWordPosition(tokens, idx) {
    const token = tokens[idx];
    if (STRUCTURAL_WORDS.has(token.value)) {
        return true;
    }

    const prev = idx > 0 ? tokens[idx - 1] : null;
    const next = idx + 1 < tokens.length ? tokens[idx + 1] : null;

    if (next && next.type === "PUNCT" && (next.value === "(" || next.value === "." || next.value === "::")) {
        return true;
    }
    if (prev && prev.type === "PUNCT" && (prev.value === "." || prev.value === "::")) {
        return true;
    }

    return false;
}

/**
 * Compares what player has typed against the challenge syntax.
 *
 * @param {string} syntax - the text player must type
 * @param {string} typed  - what the player typed
 * @returns {TypingProgress}
 */
function getTypingProgress(syntax, typed) {
    assertTyped(typed);

    let correctLength = 0;

    for (let i = 0; i < syntax.length; i++) {
        if (syntax[i] === typed[i]) {
            correctLength++;
        } else {
            break;
        }
    }

    return {
        correctLength,
        hasMistake: correctLength < typed.length,
        complete: typed === syntax,
    };
}

/**
 * Classifies a submitted line of code into one of three verdicts:
 * - `MATCH`: exact match or spacing-only difference (0 damage, attacks boss)
 * - `INCORRECT_INPUT`: syntactically valid structure, wrong value/case/name (reduced damage)
 * - `SYNTAX_ERROR`: invalid syntax, typo in keyword/function, unbalanced delimiters,
 *   or missing trailing semicolon in Java/C++ (full damage)
 *
 * @param {Challenge} challenge
 * @param {string} typed
 * @returns {SubmissionEvaluation}
 */
function evaluateSubmission(challenge, typed) {
    assertTyped(typed);

    const syntax = challenge.syntax;
    const lang = typeof challenge.language === "string"
        ? challenge.language.trim().toLowerCase()
        : "";

    // 1. Exact character-for-character match -> no damage, player attacks boss
    if (typed === syntax) {
        return {
            verdict: SUBMISSION_VERDICT.MATCH,
            errorCode: null,
        };
    }

    const trimmedTyped = typed.trim();
    if (trimmedTyped.length === 0) {
        return {
            verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
            errorCode: "SYNTAX_ERROR!",
        };
    }

    // 2. Java and C++ enforce trailing semicolons on statement prompts
    if ((lang === "java" || lang === "cpp") && syntax.trimEnd().endsWith(";") && !trimmedTyped.endsWith(";")) {
        return {
            verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
            errorCode: "MISSING_SEMICOLON!",
        };
    }

    // 3. Tokenize both sides (preserves exact string literals and operator boundaries,
    //    and catches unclosed quotes, unbalanced brackets, and bad char literals)
    const expectedLex = tokenizeCode(syntax, lang);
    const typedLex = tokenizeCode(trimmedTyped, lang);

    if (!expectedLex.ok || !typedLex.ok) {
        return {
            verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
            errorCode: "SYNTAX_ERROR!",
        };
    }

    const expectedTokens = expectedLex.tokens;
    const typedTokens = typedLex.tokens;

    if (typedTokens.length !== expectedTokens.length) {
        return {
            verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
            errorCode: "SYNTAX_ERROR!",
        };
    }

    // 4. Compare token sequences:
    //    - All token types and values equal -> MATCH (harmless spacing outside literals/operators).
    //    - Punctuation & structural keywords/functions match, but literal/number/name differs -> INCORRECT_INPUT.
    //    - Any structural mismatch -> SYNTAX_ERROR.
    let exactTokenMatch = true;

    for (let i = 0; i < expectedTokens.length; i++) {
        const exp = expectedTokens[i];
        const got = typedTokens[i];

        if (got.type !== exp.type) {
            return {
                verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
                errorCode: "SYNTAX_ERROR!",
            };
        }

        if (exp.type === "PUNCT" && got.value !== exp.value) {
            return {
                verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
                errorCode: "SYNTAX_ERROR!",
            };
        }

        if (exp.type === "WORD" && isStructuralWordPosition(expectedTokens, i) && got.value !== exp.value) {
            return {
                verdict: SUBMISSION_VERDICT.SYNTAX_ERROR,
                errorCode: "SYNTAX_ERROR!",
            };
        }

        if (got.value !== exp.value) {
            exactTokenMatch = false;
        }
    }

    if (exactTokenMatch) {
        return {
            verdict: SUBMISSION_VERDICT.MATCH,
            errorCode: null,
        };
    }

    return {
        verdict: SUBMISSION_VERDICT.INCORRECT_INPUT,
        errorCode: "INCORRECT_INPUT!",
    };
}

/**
 * Decides whether a complete submission matches the challenge syntax
 * (forgiving harmless spacing differences).
 *
 * @param {Challenge} challenge - the challenge the player was given
 * @param {string} typed        - player's submission
 * @returns {boolean}
 */
function isCorrectSubmission(challenge, typed) {
    return evaluateSubmission(challenge, typed).verdict === SUBMISSION_VERDICT.MATCH;
}

module.exports = {
    SUBMISSION_VERDICT,
    normalizeSpacing,
    getTypingProgress,
    evaluateSubmission,
    isCorrectSubmission,
};
